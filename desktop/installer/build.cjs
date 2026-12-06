const { execFileSync } = require('node:child_process')
const { mkdirSync } = require('node:fs')
const path = require('node:path')

// NSIS uses a 32-bit process even when it installs a 64-bit application.
module.exports = ({ electronPlatformName }) => {
  if (electronPlatformName !== 'win32') return
  const cwd = path.join(__dirname, '../.installer-build')
  mkdirSync(cwd, { recursive: true })
  const source = path.join(__dirname, 'field.c')
  if (process.platform === 'win32') {
    const vswhere = path.join(process.env['ProgramFiles(x86)'], 'Microsoft Visual Studio/Installer/vswhere.exe')
    const vs = execFileSync(vswhere, ['-latest', '-products', '*', '-requires',
      'Microsoft.VisualStudio.Component.VC.Tools.x86.x64', '-property', 'installationPath'], { encoding: 'utf8' }).trim()
    if (!vs) throw Error('Für den Windows-Installer werden die Visual Studio C++ Build Tools (x86) benötigt.')
    const setup = path.join(vs, 'VC/Auxiliary/Build/vcvars32.bat')
    execFileSync('cmd.exe', ['/d', '/c', 'call "%INSTATIC_VCVARS%" && cl /nologo /W4 /WX /O2 /MT /LD "%INSTATIC_FIELD%" /link /OUT:InstaticField.dll user32.lib gdi32.lib comctl32.lib uxtheme.lib dwmapi.lib'],
      { cwd, env: { ...process.env, INSTATIC_VCVARS: setup, INSTATIC_FIELD: source }, stdio: 'inherit', windowsVerbatimArguments: true })
  } else {
    execFileSync('i686-w64-mingw32-gcc', ['-Os', '-shared', '-static-libgcc', '-o', 'InstaticField.dll',
      source, '-lcomctl32', '-luxtheme', '-ldwmapi', '-lgdi32', '-luser32', '-lm'], { cwd, stdio: 'inherit' })
  }
}
