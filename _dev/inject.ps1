# 把 _dev/expansion.css + expansion.js 注入到 app/src/main/assets/index.html
# 幂等：重复执行只会替换标记块，不会重复堆叠；写入前自动备份
$ErrorActionPreference = 'Stop'

$root    = 'D:\onedrive\Desktop\DuanCengAction'
$html    = Join-Path $root 'app\src\main\assets\index.html'
$cssFile = Join-Path $root '_dev\expansion.css'
$jsFile  = Join-Path $root '_dev\expansion.js'
$bakDir  = Join-Path $root '_dev\backup'

if (-not (Test-Path $html))    { throw "找不到 index.html: $html" }
if (-not (Test-Path $cssFile)) { throw "找不到 expansion.css" }
if (-not (Test-Path $jsFile))  { throw "找不到 expansion.js" }

$START = '<!-- ===== EXPANSION v1 START ===== -->'
$END   = '<!-- ===== EXPANSION v1 END ===== -->'

$css = Get-Content $cssFile -Raw -Encoding UTF8
$js  = Get-Content $jsFile  -Raw -Encoding UTF8

# 安全检查：内联内容里绝不能出现闭合标签，否则会截断 <script>/<style>
if ($js -match '</script') { throw 'expansion.js 里出现了 </script，会导致 HTML 截断' }
if ($css -match '</style')  { throw 'expansion.css 里出现了 </style，会导致 HTML 截断' }

$doc = Get-Content $html -Raw -Encoding UTF8
Write-Output ("注入前文件大小: {0:N0} 字符" -f $doc.Length)

# 备份（保留最近 5 份）
New-Item -ItemType Directory -Force -Path $bakDir | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
Copy-Item $html (Join-Path $bakDir "index-$stamp.html") -Force
Get-ChildItem $bakDir -Filter 'index-*.html' | Sort-Object LastWriteTime -Descending |
  Select-Object -Skip 5 | ForEach-Object { Remove-Item $_.FullName -Force }
Write-Output "已备份到: _dev\backup\index-$stamp.html"

# 移除旧块
$oldPattern = [regex]::Escape($START) + '(?s).*?' + [regex]::Escape($END)
$doc = [regex]::Replace($doc, $oldPattern, '')
if ($doc -match [regex]::Escape($START)) { throw '旧注入块清理失败' }

# 组装新块
$block = @"
$START
<style>
$css
</style>
<script>
$js
</script>
$END
"@

# 插到 </body></html> 之前（文件末尾结构是 </script>\n</body></html>）
$anchor = '</body></html>'
$idx = $doc.LastIndexOf($anchor)
if ($idx -lt 0) {
  $anchor = '</body>'
  $idx = $doc.LastIndexOf($anchor)
}
if ($idx -lt 0) { throw '找不到 </body> 插入点' }

$doc = $doc.Substring(0, $idx) + "`r`n" + $block + "`r`n" + $doc.Substring($idx)

# 写回：UTF-8 无 BOM（用 .NET，PowerShell 的 -Encoding UTF8 会加 BOM）
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($html, $doc, $utf8NoBom)

$after = (Get-Item $html).Length
Write-Output ("注入后文件大小: {0:N0} 字节" -f $after)
Write-Output ("扩展块大小: CSS {0:N0} 字符 + JS {1:N0} 字符" -f $css.Length, $js.Length)

# 校验
$check = Get-Content $html -Raw -Encoding UTF8
$cntStart = ([regex]::Matches($check, [regex]::Escape($START))).Count
$cntEnd   = ([regex]::Matches($check, [regex]::Escape($END))).Count
Write-Output "标记块数量 START=$cntStart END=$cntEnd (应为 1/1)"
$bytes = [System.IO.File]::ReadAllBytes($html)
Write-Output ("文件头3字节: {0:X2} {1:X2} {2:X2} (应为 3C 21 44 = '<!D')" -f $bytes[0], $bytes[1], $bytes[2])
Write-Output "注入完成"
