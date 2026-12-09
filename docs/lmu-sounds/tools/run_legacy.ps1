$ErrorActionPreference='Stop'
$tools='C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools'
Add-Type -Path (Join-Path $tools 'mas_crack.cs')
[void][MasCrack]::Run(
 'D:\SteamLibrary\steamapps\common\Le Mans Ultimate\Installed\Commentary\Commentary\1.0\CommentaryEnglish-USA.mas',
 (Join-Path $tools 'dl\rfactor2.bms'),
 (Join-Path $tools 'out\CommentaryEnglish-USA.mas.headerdec.bin'),
 (Join-Path $tools 'out\legacy_commentary'))
