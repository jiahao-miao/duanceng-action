plugins {
    id("com.android.application") version "9.5.3" apply false
}

// 构建输出放到 OneDrive 之外：OneDrive 会锁住 build 里的临时文件，导致 packageRelease 偶发失败
layout.buildDirectory = file("D:/AndroidProjects/_build/root")
