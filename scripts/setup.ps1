1: $ErrorActionPreference = "Stop"
2: 
3: $RootDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
4: Set-Location $RootDir
5: 
6: $LibDir = Join-Path $RootDir "java-bridge\lib"
7: $BuildDir = Join-Path $RootDir "java-bridge\build"
8: $SrcDir = Join-Path $RootDir "java-bridge\src"
9: $FreeJ2meJar = Join-Path $LibDir "freej2me.jar"
10: $ZipPath = Join-Path $LibDir "freej2me_plus-v1.53.zip"
11: $DownloadUrl = "https://github.com/TASEmulators/freej2me-plus/releases/download/1.53/freej2me_plus-v1.53.zip"
12: 
13: New-Item -ItemType Directory -Force -Path $LibDir, $BuildDir, (Join-Path $RootDir "data\jars"), (Join-Path $RootDir "data\sessions") | Out-Null
14: 
15: if (-not (Test-Path $FreeJ2meJar)) {
16:     Write-Host "[setup] Downloading FreeJ2ME-Plus v1.53..."
17:     [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
18:     Invoke-WebRequest -Uri $DownloadUrl -OutFile $ZipPath -UseBasicParsing
19: 
20:     Write-Host "[setup] Inspecting archive entries..."
21:     Add-Type -AssemblyName System.IO.Compression.FileSystem
22:     $zip = [System.IO.Compression.ZipFile]::OpenRead($ZipPath)
23:     $jarEntries = $zip.Entries | Where-Object {
24:         $_.Name -like "*freej2me*.jar" -and $_.Name -notlike "*-lr.jar" -and $_.Name -notlike "*-sdl.jar"
25:     }
26:     if (-not $jarEntries) {
27:         $jarEntries = $zip.Entries | Where-Object { $_.Name -like "*.jar" -and $_.Name -notlike "*-lr.jar" -and $_.Name -notlike "*-sdl.jar" }
28:     }
29:     $chosen = $jarEntries | Select-Object -First 1
30:     if (-not $chosen) {
31:         $zip.Dispose()
32:         throw "No suitable freej2me jar found inside $ZipPath"
33:     }
34:     Write-Host "[setup] Extracting $($chosen.FullName) -> $FreeJ2meJar"
35:     [System.IO.Compression.ZipFileExtensions]::ExtractToFile($chosen, $FreeJ2meJar, $true)
36:     $zip.Dispose()
37:     Remove-Item -Force $ZipPath -ErrorAction SilentlyContinue
38: } else {
39:     Write-Host "[setup] Using existing $FreeJ2meJar"
40: }
41: 
42: Write-Host "[setup] Compiling java-bridge sources..."
43: $javaFiles = Get-ChildItem -Path $SrcDir -Recurse -Filter "*.java" | ForEach-Object { $_.FullName }
44: if (-not $javaFiles -or $javaFiles.Count -eq 0) {
45:     throw "No .java files found in $SrcDir"
46: }
47: 
48: if (Test-Path $BuildDir) {
49:     Remove-Item -Recurse -Force $BuildDir
50: }
51: New-Item -ItemType Directory -Force -Path $BuildDir | Out-Null
52: 
53: & javac --release 11 -encoding UTF-8 -cp $FreeJ2meJar -d $BuildDir @javaFiles
54: if ($LASTEXITCODE -ne 0) {
55:     throw "javac compilation failed with exit code $LASTEXITCODE"
56: }
57: Write-Host "[setup] Compiled $($javaFiles.Count) Java files into $BuildDir"
58: 
59: Write-Host "[setup] Installing Node.js dependencies..."
60: & npm install
61: if ($LASTEXITCODE -ne 0) {
62:     throw "npm install failed with exit code $LASTEXITCODE"
63: }
64: 
65: Write-Host "[setup] Done! Run 'npm start' to launch J2ME Cloud Runner."