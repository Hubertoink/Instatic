!ifndef BUILD_UNINSTALLER
  !addplugindir /x86-unicode "${PROJECT_DIR}/.installer-build"
  SetFont "Segoe UI" 9
  !define MUI_CUSTOMFUNCTION_GUIINIT InstaticTheme
  Function InstaticTheme
    InstaticField::Attach /NOUNLOAD
  FunctionEnd
!endif
