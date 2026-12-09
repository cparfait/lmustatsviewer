$ErrorActionPreference='Stop'
$tools='C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\tools'
Add-Type -Path (Join-Path $tools 'mas_crack.cs')
$mas='C:\tmp\__DEV__\_LMU_V3 - Copie\docs\lmu-sounds\Default.mas'
$bms=Join-Path $tools 'dl\rfactor2.bms'
[void][MasCrack]::DecryptRange($mas, $bms, 0x7C, $false, (Join-Path $tools 'out\t1.bin'))
[void][MasCrack]::DecryptRange($mas, $bms, 0x7C, $true,  (Join-Path $tools 'out\t2.bin'))
