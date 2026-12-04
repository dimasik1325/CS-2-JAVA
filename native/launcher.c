/*
 * ARENA STRIKE — лаунчер для Windows.
 * Встраивает dist/game.html (#embed), распаковывает в %LOCALAPPDATA%\ArenaStrike
 * и открывает в Edge/Chrome в режиме --app (окно без браузерной оболочки).
 */
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <shellapi.h>
#include <shlwapi.h>
#include <stdio.h>
#include <string.h>

#pragma comment(lib, "shell32.lib")
#pragma comment(lib, "shlwapi.lib")

static const unsigned char game_html[] = {
#embed "dist/game.html"
};

static void write_all(HANDLE h, const void *buf, DWORD len) {
    const unsigned char *p = (const unsigned char *)buf;
    while (len) {
        DWORD n = 0;
        if (!WriteFile(h, p, len, &n, NULL) || n == 0) break;
        p += n;
        len -= n;
    }
}

static int file_exists(const wchar_t *p) {
    DWORD a = GetFileAttributesW(p);
    return a != INVALID_FILE_ATTRIBUTES && !(a & FILE_ATTRIBUTE_DIRECTORY);
}

/* Запуск браузера в режиме приложения. Возвращает 1 при успехе. */
static int launch_app(const wchar_t *browser, const wchar_t *url) {
    wchar_t cmd[4096];
    _snwprintf(cmd, 4096,
        L"\"%s\" --app=\"%s\" --window-size=1440,900 --no-first-run --disable-features=Translate",
        browser, url);
    STARTUPINFOW si;
    PROCESS_INFORMATION pi;
    ZeroMemory(&si, sizeof(si));
    ZeroMemory(&pi, sizeof(pi));
    si.cb = sizeof(si);
    si.dwFlags = STARTF_USESHOWWINDOW;
    si.wShowWindow = SW_SHOW;
    BOOL ok = CreateProcessW(NULL, cmd, NULL, NULL, FALSE, 0, NULL, NULL, &si, &pi);
    if (ok) {
        CloseHandle(pi.hThread);
        CloseHandle(pi.hProcess);
        return 1;
    }
    return 0;
}

int WINAPI wWinMain(HINSTANCE hInst, HINSTANCE hPrev, PWSTR cmdLine, int showCmd) {
    (void)hInst; (void)hPrev; (void)cmdLine; (void)showCmd;

    wchar_t dir[MAX_PATH];
    DWORD n = GetEnvironmentVariableW(L"LOCALAPPDATA", dir, MAX_PATH);
    if (n == 0 || n >= MAX_PATH) {
        if (!GetTempPathW(MAX_PATH, dir)) return 1;
    }
    /* убираем завершающий слэш */
    size_t dl = wcslen(dir);
    if (dl && (dir[dl - 1] == L'\\' || dir[dl - 1] == L'/')) dir[dl - 1] = 0;

    wchar_t gameDir[MAX_PATH];
    _snwprintf(gameDir, MAX_PATH, L"%s\\ArenaStrike", dir);
    CreateDirectoryW(gameDir, NULL);

    wchar_t htmlPath[MAX_PATH];
    _snwprintf(htmlPath, MAX_PATH, L"%s\\game.html", gameDir);

    /* Всегда перезаписываем (обновление) */
    HANDLE h = CreateFileW(htmlPath, GENERIC_WRITE, 0, NULL, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
    if (h == INVALID_HANDLE_VALUE) {
        /* фолбэк: рядом с exe */
        wchar_t exePath[MAX_PATH];
        GetModuleFileNameW(NULL, exePath, MAX_PATH);
        PathRemoveFileSpecW(exePath);
        _snwprintf(htmlPath, MAX_PATH, L"%s\\game.html", exePath);
        h = CreateFileW(htmlPath, GENERIC_WRITE, 0, NULL, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
        if (h == INVALID_HANDLE_VALUE) return 1;
    }
    write_all(h, game_html, (DWORD)sizeof(game_html));
    CloseHandle(h);

    wchar_t url[2048];
    DWORD urlLen = 2048;
    if (FAILED(UrlCreateFromPathW(htmlPath, url, &urlLen, 0))) return 1;

    /* Кандидаты: Edge, Chrome (x64 / x86) */
    static const wchar_t *browsers[] = {
        L"C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
        L"C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
        L"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
        L"C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
        NULL,
    };

    for (int i = 0; browsers[i]; i++) {
        if (file_exists(browsers[i]) && launch_app(browsers[i], url)) return 0;
    }

    /* Последний шанс — системный обработчик по умолчанию */
    ShellExecuteW(NULL, L"open", htmlPath, NULL, NULL, SW_SHOWNORMAL);
    return 0;
}
