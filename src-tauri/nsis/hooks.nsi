; ─────────────────────────────────────────────────────────────────────────────
; hooks.nsi — LMU Stats Viewer custom NSIS hooks
;
; PREINSTALL  : propose de désinstaller l'ancienne V1 (0.9.x), livrée avec
;               InnoSetup — NSIS ne la voit pas et les deux cohabiteraient.
; POSTINSTALL : propose d'installer le plugin rF2 Shared Memory Map (requis
;               pour la page Live Timing).
;
; PREUNINSTALL : case « supprimer les données » cochée → propose de les garder.
;
; Le DLL rFactor2SharedMemoryMapPlugin64.dll est bundlé en tant que ressource
; Tauri et se trouve dans $INSTDIR lors de l'exécution du hook.
; Il est supprimé de $INSTDIR à la fin du hook (inutile pour l'appli elle-même).
; ─────────────────────────────────────────────────────────────────────────────

; Clés de désinstallation InnoSetup de la V1 (InnoSetup suffixe l'AppId par « _is1 »).
; - AppId fixe {A3F8C2D1-…}, posé après la 0.9.3 (setup.iss) ;
; - 0.9.3 et avant : pas d'AppId fixe, InnoSetup reprend alors AppName → « LMU Stats Viewer_is1 ».
;   Clé vue sur un poste réel (HKLM, vue 32 bits). La chercher aussi, sinon la 0.9.3 reste installée.
!define LSV_UNINST_ROOT "Software\Microsoft\Windows\CurrentVersion\Uninstall"
!define LSV_V1_UNINST_KEY "${LSV_UNINST_ROOT}\{A3F8C2D1-5E7B-4A90-B3F6-8D2E1C4F9A03}_is1"
!define LSV_V093_UNINST_KEY "${LSV_UNINST_ROOT}\LMU Stats Viewer_is1"

; Cherche UninstallString sous KEY dans HKLM 64 bits, HKLM 32 bits puis HKCU, si OUT est encore vide.
!macro lsvFindV1 OUT KEY
  ${If} ${OUT} == ""
    SetRegView 64
    ReadRegStr ${OUT} HKLM "${KEY}" "UninstallString"
    ${If} ${OUT} == ""
      SetRegView 32
      ReadRegStr ${OUT} HKLM "${KEY}" "UninstallString"
    ${EndIf}
    ${If} ${OUT} == ""
      ReadRegStr ${OUT} HKCU "${KEY}" "UninstallString"
    ${EndIf}
    SetRegView default
  ${EndIf}
!macroend

; Fenêtre de choix : toutes les langues, sur tous les Windows. Sans cette ligne, NSIS cache celles
; d'un autre jeu de caractères (russe et polonais sur un Windows français, et inversement).
!define MUI_LANGDLL_ALLLANGUAGES

; Messages dans la langue choisie au lancement de l'installateur (`$LANGUAGE`), anglais sinon.
; Ce fichier est inclus avant les langues de NSIS : `LangString` n'y est pas utilisable.
; Codes repris par l'app au premier lancement : `installer_language` (system.rs).
; Fichier en UTF-8 AVEC BOM : sans lui, NSIS lit mal les accents.
!macro lsvOld OUT
  StrCpy ${OUT} "Older version found$\n$\nLMU Stats Viewer 0.9.x is installed. The new version fully replaces it: keeping it serves no purpose and leaves two entries in the list of programs.$\n$\nUninstall it now?$\n$\n(Your data and race results are not touched. Windows may ask you to confirm.)"
  ${If} $LANGUAGE = 1036
    StrCpy ${OUT} "Ancienne version détectée$\n$\nUne version 0.9.x de LMU Stats Viewer est installée. La nouvelle version la remplace entièrement : la garder n'apporte rien et laisse deux entrées dans la liste des programmes.$\n$\nLa désinstaller maintenant ?$\n$\n(Tes données et résultats de courses ne sont pas touchés. Une confirmation Windows peut apparaître.)"
  ${EndIf}
  ${If} $LANGUAGE = 1031
    StrCpy ${OUT} "Ältere Version gefunden$\n$\nLMU Stats Viewer 0.9.x ist installiert. Die neue Version ersetzt sie vollständig: Sie zu behalten bringt nichts und hinterlässt zwei Einträge in der Programmliste.$\n$\nJetzt deinstallieren?$\n$\n(Deine Daten und Rennergebnisse bleiben erhalten. Windows fragt eventuell nach einer Bestätigung.)"
  ${EndIf}
  ${If} $LANGUAGE = 1034
    StrCpy ${OUT} "Se ha encontrado una versión antigua$\n$\nLMU Stats Viewer 0.9.x está instalado. La nueva versión lo sustituye por completo: conservarlo no aporta nada y deja dos entradas en la lista de programas.$\n$\n¿Desinstalarlo ahora?$\n$\n(Tus datos y resultados de carreras no se tocan. Windows puede pedir una confirmación.)"
  ${EndIf}
  ${If} $LANGUAGE = 1040
    StrCpy ${OUT} "Trovata una versione precedente$\n$\nLMU Stats Viewer 0.9.x è installato. La nuova versione lo sostituisce completamente: tenerlo non serve e lascia due voci nell'elenco dei programmi.$\n$\nDisinstallarlo ora?$\n$\n(I tuoi dati e i risultati delle gare non vengono toccati. Windows potrebbe chiedere una conferma.)"
  ${EndIf}
  ${If} $LANGUAGE = 1046
    StrCpy ${OUT} "Versão antiga encontrada$\n$\nO LMU Stats Viewer 0.9.x está instalado. A nova versão o substitui por completo: mantê-lo não serve para nada e deixa duas entradas na lista de programas.$\n$\nDesinstalar agora?$\n$\n(Seus dados e resultados de corridas não são alterados. O Windows pode pedir uma confirmação.)"
  ${EndIf}
  ${If} $LANGUAGE = 2070
    StrCpy ${OUT} "Versão antiga encontrada$\n$\nO LMU Stats Viewer 0.9.x está instalado. A nova versão substitui-o por completo: mantê-lo não serve para nada e deixa duas entradas na lista de programas.$\n$\nDesinstalar agora?$\n$\n(Os teus dados e resultados de corridas não são alterados. O Windows pode pedir uma confirmação.)"
  ${EndIf}
  ${If} $LANGUAGE = 1049
    StrCpy ${OUT} "Найдена старая версия$\n$\nУстановлен LMU Stats Viewer 0.9.x. Новая версия полностью его заменяет: оставлять его незачем, а в списке программ останутся две записи.$\n$\nУдалить его сейчас?$\n$\n(Твои данные и результаты гонок не пострадают. Windows может попросить подтверждение.)"
  ${EndIf}
  ${If} $LANGUAGE = 1045
    StrCpy ${OUT} "Znaleziono starszą wersję$\n$\nLMU Stats Viewer 0.9.x jest zainstalowany. Nowa wersja całkowicie go zastępuje: zostawianie go nic nie daje, a na liście programów będą dwie pozycje.$\n$\nOdinstalować go teraz?$\n$\n(Twoje dane i wyniki wyścigów pozostaną nienaruszone. Windows może poprosić o potwierdzenie.)"
  ${EndIf}
  ${If} $LANGUAGE = 1043
    StrCpy ${OUT} "Oudere versie gevonden$\n$\nLMU Stats Viewer 0.9.x is geïnstalleerd. De nieuwe versie vervangt die volledig: bewaren heeft geen zin en geeft twee vermeldingen in de lijst met programma's.$\n$\nNu verwijderen?$\n$\n(Je gegevens en raceresultaten blijven behouden. Windows kan om bevestiging vragen.)"
  ${EndIf}
!macroend

!macro lsvPluginAsk OUT
  StrCpy ${OUT} "Live Timing plugin$\n$\nThe rFactor2SharedMemoryMapPlugin64.dll plugin is not in your LMU folder. The Live page needs it.$\n$\nInstall it now in:$\n$R1$\n$\n(You can also install it later from the Live page.)"
  ${If} $LANGUAGE = 1036
    StrCpy ${OUT} "Plugin Live Timing$\n$\nLe plugin rFactor2SharedMemoryMapPlugin64.dll n'est pas dans ton dossier LMU. La page Live en a besoin.$\n$\nL'installer maintenant dans :$\n$R1$\n$\n(Tu pourras aussi l'installer plus tard depuis la page Live.)"
  ${EndIf}
  ${If} $LANGUAGE = 1031
    StrCpy ${OUT} "Live-Timing-Plugin$\n$\nDas Plugin rFactor2SharedMemoryMapPlugin64.dll fehlt in deinem LMU-Ordner. Die Live-Seite benötigt es.$\n$\nJetzt installieren in:$\n$R1$\n$\n(Du kannst es auch später auf der Live-Seite installieren.)"
  ${EndIf}
  ${If} $LANGUAGE = 1034
    StrCpy ${OUT} "Plugin Live Timing$\n$\nEl plugin rFactor2SharedMemoryMapPlugin64.dll no está en tu carpeta de LMU. La página Live lo necesita.$\n$\nInstalarlo ahora en:$\n$R1$\n$\n(También podrás instalarlo más tarde desde la página Live.)"
  ${EndIf}
  ${If} $LANGUAGE = 1040
    StrCpy ${OUT} "Plugin Live Timing$\n$\nIl plugin rFactor2SharedMemoryMapPlugin64.dll non è nella tua cartella di LMU. La pagina Live ne ha bisogno.$\n$\nInstallarlo ora in:$\n$R1$\n$\n(Potrai installarlo anche più tardi dalla pagina Live.)"
  ${EndIf}
  ${If} $LANGUAGE = 1046
    StrCpy ${OUT} "Plugin Live Timing$\n$\nO plugin rFactor2SharedMemoryMapPlugin64.dll não está na sua pasta do LMU. A página Ao vivo precisa dele.$\n$\nInstalar agora em:$\n$R1$\n$\n(Você também pode instalá-lo mais tarde na página Ao vivo.)"
  ${EndIf}
  ${If} $LANGUAGE = 2070
    StrCpy ${OUT} "Plugin Live Timing$\n$\nO plugin rFactor2SharedMemoryMapPlugin64.dll não está na tua pasta do LMU. A página Em direto precisa dele.$\n$\nInstalar agora em:$\n$R1$\n$\n(Também o podes instalar mais tarde na página Em direto.)"
  ${EndIf}
  ${If} $LANGUAGE = 1049
    StrCpy ${OUT} "Плагин Live Timing$\n$\nВ твоей папке LMU нет плагина rFactor2SharedMemoryMapPlugin64.dll. Он нужен странице Live.$\n$\nУстановить его сейчас в:$\n$R1$\n$\n(Его можно установить и позже со страницы Live.)"
  ${EndIf}
  ${If} $LANGUAGE = 1045
    StrCpy ${OUT} "Wtyczka Live Timing$\n$\nW twoim folderze LMU nie ma wtyczki rFactor2SharedMemoryMapPlugin64.dll. Strona Live jej potrzebuje.$\n$\nZainstalować ją teraz w:$\n$R1$\n$\n(Możesz ją też zainstalować później na stronie Live.)"
  ${EndIf}
  ${If} $LANGUAGE = 1043
    StrCpy ${OUT} "Live Timing-plug-in$\n$\nDe plug-in rFactor2SharedMemoryMapPlugin64.dll staat niet in je LMU-map. De pagina Live heeft die nodig.$\n$\nNu installeren in:$\n$R1$\n$\n(Je kunt hem ook later installeren via de pagina Live.)"
  ${EndIf}
!macroend

!macro lsvPluginOk OUT
  StrCpy ${OUT} "Live Timing plugin installed. The Live page is ready to use."
  ${If} $LANGUAGE = 1036
    StrCpy ${OUT} "Plugin Live Timing installé. La page Live est prête."
  ${EndIf}
  ${If} $LANGUAGE = 1031
    StrCpy ${OUT} "Live-Timing-Plugin installiert. Die Live-Seite ist einsatzbereit."
  ${EndIf}
  ${If} $LANGUAGE = 1034
    StrCpy ${OUT} "Plugin Live Timing instalado. La página Live está lista."
  ${EndIf}
  ${If} $LANGUAGE = 1040
    StrCpy ${OUT} "Plugin Live Timing installato. La pagina Live è pronta."
  ${EndIf}
  ${If} $LANGUAGE = 1046
    StrCpy ${OUT} "Plugin Live Timing instalado. A página Ao vivo está pronta."
  ${EndIf}
  ${If} $LANGUAGE = 2070
    StrCpy ${OUT} "Plugin Live Timing instalado. A página Em direto está pronta."
  ${EndIf}
  ${If} $LANGUAGE = 1049
    StrCpy ${OUT} "Плагин Live Timing установлен. Страница Live готова к работе."
  ${EndIf}
  ${If} $LANGUAGE = 1045
    StrCpy ${OUT} "Wtyczka Live Timing została zainstalowana. Strona Live jest gotowa."
  ${EndIf}
  ${If} $LANGUAGE = 1043
    StrCpy ${OUT} "Live Timing-plug-in geïnstalleerd. De pagina Live is klaar voor gebruik."
  ${EndIf}
!macroend

!macro lsvPluginFail OUT
  StrCpy ${OUT} "The plugin could not be installed. Install it from the Live page of LMU Stats Viewer."
  ${If} $LANGUAGE = 1036
    StrCpy ${OUT} "Le plugin n'a pas pu être installé. Installe-le depuis la page Live de LMU Stats Viewer."
  ${EndIf}
  ${If} $LANGUAGE = 1031
    StrCpy ${OUT} "Das Plugin konnte nicht installiert werden. Installiere es auf der Live-Seite von LMU Stats Viewer."
  ${EndIf}
  ${If} $LANGUAGE = 1034
    StrCpy ${OUT} "No se ha podido instalar el plugin. Instálalo desde la página Live de LMU Stats Viewer."
  ${EndIf}
  ${If} $LANGUAGE = 1040
    StrCpy ${OUT} "Impossibile installare il plugin. Installalo dalla pagina Live di LMU Stats Viewer."
  ${EndIf}
  ${If} $LANGUAGE = 1046
    StrCpy ${OUT} "Não foi possível instalar o plugin. Instale-o na página Ao vivo do LMU Stats Viewer."
  ${EndIf}
  ${If} $LANGUAGE = 2070
    StrCpy ${OUT} "Não foi possível instalar o plugin. Instala-o na página Em direto do LMU Stats Viewer."
  ${EndIf}
  ${If} $LANGUAGE = 1049
    StrCpy ${OUT} "Не удалось установить плагин. Установи его со страницы Live в LMU Stats Viewer."
  ${EndIf}
  ${If} $LANGUAGE = 1045
    StrCpy ${OUT} "Nie udało się zainstalować wtyczki. Zainstaluj ją na stronie Live w LMU Stats Viewer."
  ${EndIf}
  ${If} $LANGUAGE = 1043
    StrCpy ${OUT} "De plug-in kon niet worden geïnstalleerd. Installeer hem via de pagina Live van LMU Stats Viewer."
  ${EndIf}
!macroend

!macro lsvKeepData OUT
  StrCpy ${OUT} "Keep your results?$\n$\nYou asked to delete the application data: race history, settings, notes, and the link to your online times.$\n$\nKeep them anyway? You will find them again if you reinstall the app.$\n$\n(Yes: everything is kept. No: deleted for good. The game's files are not touched.)"
  ${If} $LANGUAGE = 1036
    StrCpy ${OUT} "Garder tes résultats ?$\n$\nTu as demandé de supprimer les données de l'application : historique de tes courses, réglages, notes, et le lien avec tes temps en ligne.$\n$\nLes garder quand même ? Tu les retrouveras en réinstallant l'application.$\n$\n(Oui : tout est gardé. Non : suppression définitive. Les fichiers du jeu ne sont pas touchés.)"
  ${EndIf}
  ${If} $LANGUAGE = 1031
    StrCpy ${OUT} "Deine Ergebnisse behalten?$\n$\nDu möchtest die Anwendungsdaten löschen: Rennverlauf, Einstellungen, Notizen und die Verbindung zu deinen Online-Zeiten.$\n$\nTrotzdem behalten? Nach einer Neuinstallation sind sie wieder da.$\n$\n(Ja: alles bleibt erhalten. Nein: endgültig gelöscht. Die Dateien des Spiels bleiben unberührt.)"
  ${EndIf}
  ${If} $LANGUAGE = 1034
    StrCpy ${OUT} "¿Conservar tus resultados?$\n$\nHas pedido eliminar los datos de la aplicación: historial de carreras, ajustes, notas y el enlace con tus tiempos en línea.$\n$\n¿Conservarlos de todos modos? Los recuperarás al reinstalar la aplicación.$\n$\n(Sí: se conserva todo. No: eliminación definitiva. Los archivos del juego no se tocan.)"
  ${EndIf}
  ${If} $LANGUAGE = 1040
    StrCpy ${OUT} "Conservare i tuoi risultati?$\n$\nHai chiesto di cancellare i dati dell'applicazione: storico delle gare, impostazioni, note e il collegamento ai tuoi tempi online.$\n$\nConservarli comunque? Li ritroverai reinstallando l'applicazione.$\n$\n(Sì: tutto viene conservato. No: cancellazione definitiva. I file del gioco non vengono toccati.)"
  ${EndIf}
  ${If} $LANGUAGE = 1046
    StrCpy ${OUT} "Manter seus resultados?$\n$\nVocê pediu para remover os dados do programa: histórico de corridas, configurações, notas e a ligação com seus tempos online.$\n$\nManter mesmo assim? Você os recupera ao reinstalar o aplicativo.$\n$\n(Sim: tudo é mantido. Não: remoção definitiva. Os arquivos do jogo não são alterados.)"
  ${EndIf}
  ${If} $LANGUAGE = 2070
    StrCpy ${OUT} "Manter os teus resultados?$\n$\nPediste para eliminar os dados da aplicação: histórico de corridas, definições, notas e a ligação aos teus tempos online.$\n$\nManter mesmo assim? Recuperas tudo ao reinstalar a aplicação.$\n$\n(Sim: tudo é mantido. Não: eliminação definitiva. Os ficheiros do jogo não são alterados.)"
  ${EndIf}
  ${If} $LANGUAGE = 1049
    StrCpy ${OUT} "Сохранить твои результаты?$\n$\nВыбрано удаление данных приложения: история гонок, настройки, заметки и связь с твоими временами онлайн.$\n$\nВсё же сохранить их? Они вернутся, если установить приложение снова.$\n$\n(Да: всё сохраняется. Нет: удаление навсегда. Файлы игры не затрагиваются.)"
  ${EndIf}
  ${If} $LANGUAGE = 1045
    StrCpy ${OUT} "Zachować twoje wyniki?$\n$\nWybrano usunięcie danych aplikacji: historii wyścigów, ustawień, notatek i powiązania z twoimi czasami online.$\n$\nMimo to je zachować? Odzyskasz je po ponownej instalacji aplikacji.$\n$\n(Tak: wszystko zostaje. Nie: trwałe usunięcie. Pliki gry pozostają nienaruszone.)"
  ${EndIf}
  ${If} $LANGUAGE = 1043
    StrCpy ${OUT} "Je resultaten bewaren?$\n$\nJe hebt gekozen om de app-gegevens te verwijderen: racegeschiedenis, instellingen, notities en de koppeling met je online tijden.$\n$\nToch bewaren? Je vindt ze terug als je de app opnieuw installeert.$\n$\n(Ja: alles blijft bewaard. Nee: definitief verwijderd. De bestanden van de game blijven ongemoeid.)"
  ${EndIf}
!macroend

; Désinstallation : les données restent, sauf si la case « Supprimer les données » est cochée. Dans
; ce cas, on propose une dernière fois de les garder (Oui par défaut). Jamais posé lors d'une mise
; à jour ni en silencieux : la case n'y est pas affichée.
!macro NSIS_HOOK_PREUNINSTALL
  ${If} $DeleteAppDataCheckboxState = 1
  ${AndIf} $UpdateMode <> 1
  ${AndIfNot} ${Silent}
    Push $R2
    !insertmacro lsvKeepData $R2
    MessageBox MB_YESNO|MB_ICONQUESTION "$R2" IDNO lsv_delete_data
    StrCpy $DeleteAppDataCheckboxState 0
    lsv_delete_data:
    Pop $R2
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREINSTALL
  Push $R0
  Push $R2

  ; Uniquement en installation interactive : lors d'une mise à jour auto
  ; (updater Tauri, /UPDATE /P /R) une MessageBox bloquerait le processus.
  ${If} $UpdateMode <> 1
    ${If} $PassiveMode <> 1
      ${IfNot} ${Silent}

        ; ── Recherche de l'ancienne installation ───────────────────────────
        ; La V1 s'installait en admin (HKLM) mais l'utilisateur pouvait
        ; basculer en installation par utilisateur (HKCU) : on teste les
        ; trois vues du registre, pour les deux clés possibles.
        StrCpy $R0 ""
        !insertmacro lsvFindV1 $R0 "${LSV_V1_UNINST_KEY}"
        !insertmacro lsvFindV1 $R0 "${LSV_V093_UNINST_KEY}"

        ${If} $R0 != ""
          !insertmacro lsvOld $R2
          MessageBox MB_YESNO|MB_ICONQUESTION "$R2" IDNO lsv_keep_v1

          ; UninstallString est entre guillemets : on les retire pour ExecShellWait.
          StrCpy $R2 $R0 1
          ${If} $R2 == '"'
            StrCpy $R0 $R0 "" 1
            StrCpy $R0 $R0 -1
          ${EndIf}
          ; ExecShellWait (ShellExecute) et non ExecWait (CreateProcess) : la V1 installée en
          ; admin demande l'élévation, que CreateProcess refuse sans rien dire depuis cet
          ; installateur par utilisateur. Drapeaux silencieux d'InnoSetup.
          ExecShellWait "" "$R0" "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART"

          lsv_keep_v1:
        ${EndIf}

      ${EndIf}
    ${EndIf}
  ${EndIf}

  Pop $R2
  Pop $R0
!macroend

!macro NSIS_HOOK_POSTINSTALL
  Push $R0
  Push $R1
  Push $R2

  ; ── Plugin Live Timing ─────────────────────────────────────────────────────
  ; Ne proposer que lors d'une installation interactive (pas lors d'une mise a
  ; jour automatique via le plugin updater Tauri qui passe /UPDATE /P /R).
  ; En mode passif ($PassiveMode=1) ou silencieux, les MessageBox resteraient
  ; visibles meme si les pages sont sautees — on les evite explicitement.
  ${If} $UpdateMode <> 1
    ${If} $PassiveMode <> 1
      ${IfNot} ${Silent}

        ; ── Détection du chemin Steam ──────────────────────────────────────
        ; Essayer HKLM 64-bit → HKLM 32-bit → HKCU (portables / installations custom)
        ReadRegStr $R0 HKLM "SOFTWARE\Wow6432Node\Valve\Steam" "InstallPath"
        ${If} $R0 == ""
          ReadRegStr $R0 HKLM "SOFTWARE\Valve\Steam" "InstallPath"
        ${EndIf}
        ${If} $R0 == ""
          ReadRegStr $R0 HKCU "SOFTWARE\Valve\Steam" "SteamPath"
        ${EndIf}

        ${If} $R0 != ""
          StrCpy $R1 "$R0\steamapps\common\Le Mans Ultimate\Plugins"

          ; Vérifier que le dossier Plugins de LMU existe (LMU est installé)
          ${If} ${FileExists} "$R1\*.*"

            ; Proposer uniquement si le plugin n'est pas déjà présent
            ${IfNot} ${FileExists} "$R1\rFactor2SharedMemoryMapPlugin64.dll"

              !insertmacro lsvPluginAsk $R2
              MessageBox MB_YESNO|MB_ICONQUESTION "$R2" IDNO lmu_skip_plugin

              CopyFiles /SILENT "$INSTDIR\rFactor2SharedMemoryMapPlugin64.dll" "$R1\"

              ${If} ${FileExists} "$R1\rFactor2SharedMemoryMapPlugin64.dll"
                !insertmacro lsvPluginOk $R2
                MessageBox MB_OK|MB_ICONINFORMATION "$R2"
              ${Else}
                !insertmacro lsvPluginFail $R2
                MessageBox MB_OK|MB_ICONEXCLAMATION "$R2"
              ${EndIf}

              lmu_skip_plugin:
            ${EndIf}
          ${EndIf}
        ${EndIf}

      ${EndIf}
    ${EndIf}
  ${EndIf}

  ; ── Nettoyage : supprimer le DLL de $INSTDIR ──────────────────────────────
  ; Le DLL a été copié dans $INSTDIR par le bundler Tauri (ressource).
  ; L'application ne l'utilise pas directement — on le supprime ici pour
  ; ne pas encombrer le dossier d'installation.
  Delete "$INSTDIR\rFactor2SharedMemoryMapPlugin64.dll"

  Pop $R2
  Pop $R1
  Pop $R0
!macroend
