// Native presentation layer for the existing NSIS wizard. NSIS owns input,
// navigation, elevation, installation, and the progress control's value.
#define UNICODE
#define _UNICODE
#define _WIN32_WINNT 0x0601
#include <windows.h>
#include <commctrl.h>
#include <dwmapi.h>
#include <math.h>
#include <stdint.h>
#include <stdlib.h>

static HWND wizard;
static HBRUSH field, surface;
static HBITMAP image;
static uint32_t *pixels;
static int width, height, size, pitch;
static double scale, elapsed;
static ULONGLONG lastTick;
static BOOL animate;
static UINT_PTR timer;
#define REFRESH_CHILDREN (WM_APP + 0x370)

typedef struct {
    int x, y;
    double ridge, phase, weight;
    BOOL mint;
} Dot;
typedef struct {
    POINT at;
    double start;
} Ripple;
static Dot *dots;
static int dotCount, rippleCount;
static Ripple ripples[6];
static BOOL hovered;

static double randomUnit(uint32_t n) {
    n = (n ^ (n >> 16)) * 0x45d9f3bu;
    n = (n ^ (n >> 16)) * 0x45d9f3bu;
    return (n ^ (n >> 16)) / 4294967296.0;
}

static void layoutField(void) {
    RECT rect;
    GetClientRect(wizard, &rect);
    if (image && width == rect.right && height == rect.bottom)
        return;
    if (image)
        DeleteObject(image);
    free(dots);
    dots = NULL;
    dotCount = 0;
    width = rect.right;
    height = rect.bottom;
    HDC dc = GetDC(wizard);
    scale = GetDeviceCaps(dc, LOGPIXELSX) / 96.0;
    size = max(1, (int)round(5 * scale));
    pitch = max(size + 1, (int)round(10 * scale));
    BITMAPINFO info = {0};
    info.bmiHeader.biSize = sizeof(BITMAPINFOHEADER);
    info.bmiHeader.biWidth = width;
    info.bmiHeader.biHeight = -height;
    info.bmiHeader.biPlanes = 1;
    info.bmiHeader.biBitCount = 32;
    image = CreateDIBSection(dc, &info, DIB_RGB_COLORS, (void **)&pixels, NULL, 0);
    ReleaseDC(wizard, dc);
    if (!image)
        return;
    dots = calloc((size_t)(width / pitch + 1) * (height / pitch + 1), sizeof(Dot));
    if (!dots)
        return;
    uint32_t cell = 0;
    for (int y = 2; y + size <= height; y += pitch) {
        for (int x = 2; x + size <= width; x += pitch, ++cell) {
            if (randomUnit(cell + 41) > 0.72)
                continue;
            double u = (double)x / width, v = (double)y / height;
            Dot *dot = &dots[dotCount++];
            dot->x = x;
            dot->y = y;
            dot->ridge = (v - 0.52 + 0.29 * sin(5.4 * u - 0.6) + 0.14 * sin(8 * u + 3 * v)) * 8.6;
            dot->phase = 6.283 * randomUnit(cell + 71);
            dot->weight = (0.25 + 0.35 * v) * (0.65 + 0.35 * sin(19 * u + cos(9 * v)) * cos(15 * v - 7 * u));
            dot->mint = randomUnit(cell + 213) < 0.23;
        }
    }
}

static void updatePointer(void) {
    POINT at;
    GetCursorPos(&at);
    HWND hit = WindowFromPoint(at);
    BOOL inside = hit == wizard || IsChild(wizard, hit);
    ScreenToClient(wizard, &at);
    while (rippleCount && elapsed - ripples[0].start >= 1.1) {
        --rippleCount;
        memmove(ripples, ripples + 1, rippleCount * sizeof(Ripple));
    }
    static POINT previous;
    BOOL moved = previous.x != at.x || previous.y != at.y;
    if (inside && (!hovered || moved) && rippleCount < 6) {
        Ripple *recent = rippleCount ? &ripples[rippleCount - 1] : NULL;
        if (!recent || (elapsed - recent->start > 0.2 &&
                        (!hovered || hypot(at.x - recent->at.x, at.y - recent->at.y) > 24 * scale))) {
            ripples[rippleCount].at = at;
            ripples[rippleCount++].start = elapsed;
        }
    }
    previous = at;
    hovered = inside;
}

static void drawField(void) {
    layoutField();
    if (!image)
        return;
    if (animate)
        updatePointer();
    for (int i = 0; i < width * height; ++i)
        pixels[i] = 0x101010;
    for (int i = 0; i < dotCount; ++i) {
        Dot *d = &dots[i];
        double crest = (1 + cos(d->ridge - elapsed * 0.242)) * 0.5;
        double pulse = (1 + sin(d->phase + elapsed * 0.8)) * 0.5;
        double alpha = d->weight * (0.10 + 0.74 * pow(crest, 4)) * (0.35 + 0.65 * pulse * pulse);
        double ox = 0, oy = 0;
        for (int k = 0; k < rippleCount; ++k) {
            double dx = (d->x + size * 0.5 - ripples[k].at.x) / scale;
            double dy = (d->y + size * 0.5 - ripples[k].at.y) / scale;
            double age = elapsed - ripples[k].start, progress = age / 1.1;
            if (fabs(dx) > 175 || fabs(dy) > 175)
                continue;
            double distance = hypot(dx, dy), phase = (distance - 145 * progress) / 30;
            if (distance < 1 || fabs(phase) >= 1)
                continue;
            double env = pow(1 - phase * phase, 2) * (1 - progress) * fmin(1, age * 14);
            double shift = sin(phase * 3.14159) * env * 18.7 * scale;
            ox += dx / distance * shift;
            oy += dy / distance * shift;
            alpha += env * 0.23;
        }
        alpha = fmin(1, alpha);
        uint32_t rgb = ((uint32_t)(16 + alpha * (d->mint ? 181 : 151)) << 16) |
                       ((uint32_t)(16 + alpha * (d->mint ? 229 : 163)) << 8) |
                       (uint32_t)(16 + alpha * (d->mint ? 202 : 160));
        int x = d->x + (int)round(ox), y = d->y + (int)round(oy);
        for (int row = max(0, y); row < min(height, y + size); ++row)
            for (int col = max(0, x); col < min(width, x + size); ++col)
                pixels[row * width + col] = rgb;
    }
    HBRUSH next = CreatePatternBrush(image);
    if (next) {
        if (field)
            DeleteObject(field);
        field = next;
    }
}

static HBRUSH backdrop(HWND target, HDC dc) {
    POINT origin = {0, 0};
    MapWindowPoints(target, wizard, &origin, 1);
    SetBrushOrgEx(dc, -origin.x, -origin.y, NULL);
    return field ? field : surface;
}

static void fill(HDC dc, RECT r, COLORREF color) {
    SetDCBrushColor(dc, color);
    FillRect(dc, &r, (HBRUSH)GetStockObject(DC_BRUSH));
}

enum Kind { Dialog, Button, Progress, Artwork, Group, Decoration };

static void paintControl(HWND w, HDC dc, enum Kind kind) {
    RECT r;
    GetClientRect(w, &r);
    if (kind == Artwork) {
        FillRect(dc, &r, backdrop(w, dc));
    } else if (kind == Group) {
        // The text box and browse button are sibling controls inside this frame.
        // Only paint the caption and outline so their native painting stays intact.
        WCHAR title[256];
        GetWindowText(w, title, 256);
        HGDIOBJ font = SelectObject(dc, (HFONT)SendMessage(w, WM_GETFONT, 0, 0));
        RECT label = {8, 0, r.right - 8, 0};
        DrawText(dc, title, -1, &label, DT_SINGLELINE | DT_CALCRECT);
        r.top = label.bottom / 2;
        SetDCBrushColor(dc, RGB(56, 56, 56));
        FrameRect(dc, &r, (HBRUSH)GetStockObject(DC_BRUSH));
        FillRect(dc, &label, backdrop(w, dc));
        SetTextColor(dc, RGB(223, 223, 223));
        SetBkMode(dc, TRANSPARENT);
        DrawText(dc, title, -1, &label, DT_SINGLELINE);
        SelectObject(dc, font);
    } else if (kind == Progress) {
        PBRANGE range;
        SendMessage(w, PBM_GETRANGE, TRUE, (LPARAM)&range);
        int pos = (int)SendMessage(w, PBM_GETPOS, 0, 0);
        FillRect(dc, &r, backdrop(w, dc));
        InflateRect(&r, 0, (int)(-r.bottom / 4));
        fill(dc, r, RGB(48, 48, 48));
        if (range.iHigh > range.iLow) {
            r.right = MulDiv(r.right, pos - range.iLow, range.iHigh - range.iLow);
            fill(dc, r, RGB(197, 245, 218));
        }
    } else {
        BOOL enabled = IsWindowEnabled(w);
        LRESULT state = SendMessage(w, BM_GETSTATE, 0, 0);
        DWORD style = (DWORD)GetWindowLongPtr(w, GWL_STYLE) & BS_TYPEMASK;
        BOOL push = style == BS_PUSHBUTTON || style == BS_DEFPUSHBUTTON;
        COLORREF ink = enabled ? RGB(243, 243, 243) : RGB(145, 145, 145);
        RECT label = r;
        if (push) {
            BOOL primary = enabled && GetDlgCtrlID(w) == IDOK;
            COLORREF base = primary ? RGB(234, 234, 234) : RGB(44, 44, 44);
            if (state & BST_PUSHED)
                base = primary ? RGB(200, 200, 200) : RGB(69, 69, 69);
            FillRect(dc, &r, backdrop(w, dc));
            HGDIOBJ brush = SelectObject(dc, GetStockObject(DC_BRUSH));
            HGDIOBJ pen = SelectObject(dc, GetStockObject(NULL_PEN));
            SetDCBrushColor(dc, base);
            RoundRect(dc, r.left, r.top, r.right, r.bottom, 7, 7);
            SelectObject(dc, pen);
            SelectObject(dc, brush);
            if (GetProp(w, L"InstaticElevationShield")) {
                int side = (int)round(14 * scale);
                DrawIconEx(dc, 4, (r.bottom - side) / 2, LoadIcon(NULL, IDI_SHIELD), side, side, 0, NULL,
                           DI_NORMAL);
                label.left += side;
            }
            if (primary)
                ink = RGB(20, 20, 20);
        } else {
            FillRect(dc, &r, backdrop(w, dc));
            int side = (int)round(13 * scale);
            RECT box = {1, (r.bottom - side) / 2, 1 + side, (r.bottom + side) / 2};
            BOOL radio = style == BS_RADIOBUTTON || style == BS_AUTORADIOBUTTON;
            HGDIOBJ oldBrush = SelectObject(dc, GetStockObject(DC_BRUSH));
            HGDIOBJ oldPen = SelectObject(dc, GetStockObject(DC_PEN));
            SetDCPenColor(dc, ink);
            SetDCBrushColor(dc, RGB(30, 30, 30));
            if (radio)
                Ellipse(dc, box.left, box.top, box.right, box.bottom);
            else
                Rectangle(dc, box.left, box.top, box.right, box.bottom);
            if (SendMessage(w, BM_GETCHECK, 0, 0) == BST_CHECKED) {
                InflateRect(&box, -3, -3);
                SetDCPenColor(dc, RGB(197, 245, 218));
                SetDCBrushColor(dc, RGB(197, 245, 218));
                if (radio)
                    Ellipse(dc, box.left, box.top, box.right, box.bottom);
                else
                    Rectangle(dc, box.left, box.top, box.right, box.bottom);
            }
            SelectObject(dc, oldBrush);
            SelectObject(dc, oldPen);
            label.left = side + (int)round(6 * scale);
        }
        WCHAR title[512];
        GetWindowText(w, title, 512);
        HGDIOBJ old = SelectObject(dc, (HFONT)SendMessage(w, WM_GETFONT, 0, 0));
        SetBkMode(dc, TRANSPARENT);
        SetTextColor(dc, ink);
        UINT flags = DT_SINGLELINE | DT_VCENTER | (push ? DT_CENTER : DT_LEFT);
        LRESULT cues = SendMessage(w, WM_QUERYUISTATE, 0, 0);
        DrawText(dc, title, -1, &label, flags | ((cues & UISF_HIDEACCEL) ? DT_HIDEPREFIX : 0));
        if (GetFocus() == w && !(cues & UISF_HIDEFOCUS)) {
            InflateRect(&r, -2, -2);
            DrawFocusRect(dc, &r);
        }
        SelectObject(dc, old);
    }
}

static BOOL CALLBACK styleChild(HWND w, LPARAM unused);

static LRESULT CALLBACK themed(HWND w, UINT msg, WPARAM wp, LPARAM lp, UINT_PTR id, DWORD_PTR data) {
    enum Kind kind = (enum Kind)data;
    if (kind == Decoration && msg == WM_WINDOWPOSCHANGING) {
        WINDOWPOS *pos = (WINDOWPOS *)lp;
        if (pos->flags & SWP_SHOWWINDOW)
            pos->flags = (pos->flags & ~SWP_SHOWWINDOW) | SWP_HIDEWINDOW;
    }
    if (kind == Button && msg == BCM_SETSHIELD) {
        if (lp)
            SetProp(w, L"InstaticElevationShield", (HANDLE)1);
        else
            RemoveProp(w, L"InstaticElevationShield");
    }
    if (kind != Dialog && kind != Decoration && (msg == WM_PAINT || msg == WM_PRINTCLIENT)) {
        PAINTSTRUCT ps;
        HDC dc = msg == WM_PAINT ? BeginPaint(w, &ps) : (HDC)wp;
        paintControl(w, dc, kind);
        if (msg == WM_PAINT)
            EndPaint(w, &ps);
        return 0;
    }
    if (kind == Dialog) {
        HDC dc = (HDC)wp;
        switch (msg) {
        case WM_ERASEBKGND: {
            RECT r;
            GetClientRect(w, &r);
            FillRect(dc, &r, backdrop(w, dc));
            return TRUE;
        }
        case WM_CTLCOLORSTATIC:
        case WM_CTLCOLORBTN:
        case WM_CTLCOLORDLG:
            SetBkMode(dc, TRANSPARENT);
            SetTextColor(dc, RGB(237, 237, 237));
            return (LRESULT)backdrop((HWND)lp, dc);
        case WM_CTLCOLOREDIT:
        case WM_CTLCOLORLISTBOX:
            SetTextColor(dc, RGB(243, 243, 243));
            SetBkColor(dc, RGB(40, 40, 40));
            return (LRESULT)surface;
        case WM_PARENTNOTIFY:
            if (LOWORD(wp) == WM_CREATE)
                PostMessage(wizard, REFRESH_CHILDREN, 0, 0);
            break;
        case REFRESH_CHILDREN:
            EnumChildWindows(wizard, styleChild, 0);
            break;
        case WM_SETTINGCHANGE:
            SystemParametersInfo(SPI_GETCLIENTAREAANIMATION, 0, &animate, 0);
            rippleCount = 0;
            drawField();
            RedrawWindow(wizard, NULL, NULL, RDW_INVALIDATE | RDW_ERASE | RDW_ALLCHILDREN);
            break;
        case WM_TIMER:
            if (w == wizard && wp == timer) {
                ULONGLONG now = GetTickCount64();
                if (animate && IsWindowVisible(w) && !IsIconic(w)) {
                    elapsed += fmin((now - lastTick) / 1000.0, 0.1);
                    drawField();
                    RedrawWindow(w, NULL, NULL, RDW_INVALIDATE | RDW_ERASE | RDW_ALLCHILDREN);
                }
                lastTick = now;
                return 0;
            }
            break;
        }
    }
    if (msg == WM_NCDESTROY) {
        RemoveWindowSubclass(w, themed, id);
        if (kind == Button)
            RemoveProp(w, L"InstaticElevationShield");
        if (w == wizard) {
            KillTimer(w, timer);
            DeleteObject(field);
            DeleteObject(surface);
            DeleteObject(image);
            free(dots);
        }
    }
    return DefSubclassProc(w, msg, wp, lp);
}

static BOOL CALLBACK styleChild(HWND w, LPARAM unused) {
    (void)unused;
    WCHAR name[40];
    GetClassName(w, name, 40);
    DWORD style = (DWORD)GetWindowLongPtr(w, GWL_STYLE);
    enum Kind kind;
    if (!lstrcmpi(name, L"#32770") || !lstrcmpi(name, L"nsis_dialog"))
        kind = Dialog;
    else if (!lstrcmpi(name, L"Button") && (style & BS_TYPEMASK) == BS_GROUPBOX)
        kind = Group;
    else if (!lstrcmpi(name, L"Button"))
        kind = Button;
    else if (!lstrcmpi(name, PROGRESS_CLASS))
        kind = Progress;
    else if (!lstrcmpi(name, L"Static") && (style & SS_TYPEMASK) == SS_BITMAP)
        kind = Artwork;
    else
        return TRUE;
    SetWindowSubclass(w, themed, 1, kind);
    return TRUE;
}

// Standard Unicode NSIS plug-in entry point. No stack arguments or return value.
__declspec(dllexport) void __cdecl Attach(HWND parent, int chars, WCHAR *vars, void *stack, void *extra) {
    (void)chars;
    (void)vars;
    (void)stack;
    (void)extra;
    HIGHCONTRAST contrast = {sizeof(HIGHCONTRAST), 0, NULL};
    SystemParametersInfo(SPI_GETHIGHCONTRAST, sizeof(contrast), &contrast, 0);
    if (!parent || (contrast.dwFlags & HCF_HIGHCONTRASTON))
        return;
    wizard = parent;
    BOOL dark = TRUE;
    DwmSetWindowAttribute(parent, 20, &dark, sizeof(dark));
    SystemParametersInfo(SPI_GETCLIENTAREAANIMATION, 0, &animate, 0);
    surface = CreateSolidBrush(RGB(40, 40, 40));
    drawField();
    SetWindowLongPtr(wizard, GWL_EXSTYLE, GetWindowLongPtr(wizard, GWL_EXSTYLE) | WS_EX_COMPOSITED);
    SetWindowSubclass(wizard, themed, 1, Dialog);
    // Modern UI stacks opaque decorative statics on top of the header and
    // branding. The field replaces these layers, leaving the actual labels.
    const int decorations[] = {1034, 1028, 1035, 1036, 1045};
    for (size_t i = 0; i < sizeof(decorations) / sizeof(*decorations); ++i) {
        HWND child = GetDlgItem(parent, decorations[i]);
        SetWindowSubclass(child, themed, 1, Decoration);
        ShowWindow(child, SW_HIDE);
    }
    EnumChildWindows(parent, styleChild, 0);
    lastTick = GetTickCount64();
    timer = SetTimer(parent, 0x4370, 50, NULL);
}
