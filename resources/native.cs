// =========================================================================================
// Industrial Hub - Display Calibration Native Helper
// -----------------------------------------------------------------------------------------
// This open-source helper module provides standard Windows desktop display calibration
// services for the Industrial Hub application.
//
// 1. Hardware Display Calibration:
//    Utilizes official Win32 GDI functions (CreateDC, SetDeviceGammaRamp, DeleteDC) to adjust
//    display gamma and contrast curves globally across connected monitors. This is used for
//    general desktop visibility, dark video/media viewing, and reading comfort, similar to
//    utilities like f.lux or Twinkle Tray. It operates strictly through standard Windows video
//    calibration interfaces without touching any game files or third-party process memory.
//
// 2. Windows Recycle Bin Utilities:
//    Uses standard Win32 Shell API (SHQueryRecycleBinW, SHEmptyRecycleBinW in shell32.dll)
//    to query Recycle Bin size/item count and empty it when explicitly requested by the user.
//
// 3. Read-Only Top-Level Window Geometry Tracker:
//    Uses standard Win32/DWM read-only APIs (EnumWindows, IsWindowVisible, IsIconic,
//    DwmGetWindowAttribute, GetWindowRect, GetClassName) to report visible top-level window
//    bounds in screen pixels for the Seasonal Effects overlay. Zero hooks, zero injection.
// =========================================================================================

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

public class DisplayInfo {
    public string DeviceName;
    public bool Primary;
    public string MonitorName;
    public string AdapterName;
    public int Width;
    public int Height;
    public int Left;
    public int Top;
}

public class DisplayEnumerator {
    private const uint DISPLAY_DEVICE_ATTACHED_TO_DESKTOP = 0x00000001;
    private const uint DISPLAY_DEVICE_PRIMARY_DEVICE = 0x00000004;
    private const uint DISPLAY_DEVICE_MIRRORING_DRIVER = 0x00000008;
    private const uint MONITORINFOF_PRIMARY = 0x00000001;
    private const int PROCESS_PER_MONITOR_DPI_AWARE = 2;

    private delegate bool MonitorEnumProc(IntPtr hMonitor, IntPtr hdcMonitor, ref RECT lprcMonitor, IntPtr dwData);

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct MONITORINFOEXW {
        public uint cbSize;
        public RECT rcMonitor;
        public RECT rcWork;
        public uint dwFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
        public string szDevice;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct DISPLAY_DEVICEW {
        public uint cb;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
        public string DeviceName;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
        public string DeviceString;
        public uint StateFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
        public string DeviceID;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
        public string DeviceKey;
    }

    [DllImport("user32.dll")]
    private static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr lprcClip, MonitorEnumProc lpfnEnum, IntPtr dwData);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern bool GetMonitorInfoW(IntPtr hMonitor, ref MONITORINFOEXW lpmi);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern bool EnumDisplayDevicesW(string lpDevice, uint iDevNum, ref DISPLAY_DEVICEW lpDisplayDevice, uint dwFlags);

    [DllImport("user32.dll")]
    private static extern bool SetProcessDpiAwarenessContext(IntPtr dpiContext);

    [DllImport("user32.dll")]
    private static extern bool SetProcessDPIAware();

    [DllImport("shcore.dll")]
    private static extern int SetProcessDpiAwareness(int awareness);

    public static void EnablePerMonitorDpiAwareness() {
        try {
            // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4
            if (SetProcessDpiAwarenessContext(new IntPtr(-4))) {
                return;
            }
        } catch {
            // Fall through to Windows 8.1 / Vista APIs
        }

        try {
            if (SetProcessDpiAwareness(PROCESS_PER_MONITOR_DPI_AWARE) == 0) {
                return;
            }
        } catch {
            // Fall through to Vista API
        }

        try {
            SetProcessDPIAware();
        } catch {
            // Ignore
        }
    }

    public static string CleanDeviceName(string raw) {
        if (string.IsNullOrEmpty(raw)) return string.Empty;
        int nullIdx = raw.IndexOf('\0');
        string trimmed = nullIdx >= 0 ? raw.Substring(0, nullIdx) : raw;
        return trimmed.Trim();
    }

    public static string JsonEscape(string s) {
        if (string.IsNullOrEmpty(s)) return string.Empty;
        var sb = new StringBuilder(s.Length + 8);
        for (int i = 0; i < s.Length; i++) {
            char c = s[i];
            if (c == '\\') sb.Append("\\\\");
            else if (c == '"') sb.Append("\\\"");
            else if (c == '\b') sb.Append("\\b");
            else if (c == '\f') sb.Append("\\f");
            else if (c == '\n') sb.Append("\\n");
            else if (c == '\r') sb.Append("\\r");
            else if (c == '\t') sb.Append("\\t");
            else if (c < 0x20) sb.AppendFormat("\\u{0:x4}", (int)c);
            else sb.Append(c);
        }
        return sb.ToString();
    }

    private static void PopulateNames(DisplayInfo info, Dictionary<string, string> adapterMap) {
        if (info == null || string.IsNullOrEmpty(info.DeviceName)) return;
        string adapterName;
        if (adapterMap.TryGetValue(info.DeviceName, out adapterName) && !string.IsNullOrEmpty(adapterName)) {
            info.AdapterName = adapterName;
        }
        try {
            var monDev = new DISPLAY_DEVICEW();
            monDev.cb = (uint)Marshal.SizeOf(typeof(DISPLAY_DEVICEW));
            if (EnumDisplayDevicesW(info.DeviceName, 0, ref monDev, 0)) {
                string monName = CleanDeviceName(monDev.DeviceString);
                if (!string.IsNullOrEmpty(monName)) {
                    info.MonitorName = monName;
                }
            }
        } catch {
            // Ignore monitor friendly name lookup failure
        }
        if (info.MonitorName == null) info.MonitorName = string.Empty;
        if (info.AdapterName == null) info.AdapterName = string.Empty;
    }

    public static List<DisplayInfo> GetDisplays() {
        EnablePerMonitorDpiAwareness();

        var result = new List<DisplayInfo>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var byName = new Dictionary<string, DisplayInfo>(StringComparer.OrdinalIgnoreCase);
        var adapterMap = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

        try {
            uint devIdx = 0;
            while (devIdx < 64) {
                var adapter = new DISPLAY_DEVICEW();
                adapter.cb = (uint)Marshal.SizeOf(typeof(DISPLAY_DEVICEW));
                if (!EnumDisplayDevicesW(null, devIdx, ref adapter, 0)) break;
                devIdx++;

                string name = CleanDeviceName(adapter.DeviceName);
                if (string.IsNullOrEmpty(name)) continue;
                string adapterStr = CleanDeviceName(adapter.DeviceString);
                if (!string.IsNullOrEmpty(adapterStr) && !adapterMap.ContainsKey(name)) {
                    adapterMap[name] = adapterStr;
                }

                if ((adapter.StateFlags & DISPLAY_DEVICE_ATTACHED_TO_DESKTOP) != 0 &&
                    (adapter.StateFlags & DISPLAY_DEVICE_MIRRORING_DRIVER) == 0) {
                    if (seen.Add(name)) {
                        var info = new DisplayInfo();
                        info.DeviceName = name;
                        info.Primary = (adapter.StateFlags & DISPLAY_DEVICE_PRIMARY_DEVICE) != 0;
                        info.MonitorName = string.Empty;
                        info.AdapterName = adapterStr ?? string.Empty;
                        byName[name] = info;
                        result.Add(info);
                    }
                }
            }
        } catch {
            // Continue to EnumDisplayMonitors fallback
        }

        try {
            EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate(IntPtr hMonitor, IntPtr hdcMonitor, ref RECT lprcMonitor, IntPtr dwData) {
                var mi = new MONITORINFOEXW();
                mi.cbSize = (uint)Marshal.SizeOf(typeof(MONITORINFOEXW));
                if (GetMonitorInfoW(hMonitor, ref mi)) {
                    string name = CleanDeviceName(mi.szDevice);
                    if (!string.IsNullOrEmpty(name)) {
                        bool isPrimary = (mi.dwFlags & MONITORINFOF_PRIMARY) != 0;
                        int w = mi.rcMonitor.Right - mi.rcMonitor.Left;
                        int h = mi.rcMonitor.Bottom - mi.rcMonitor.Top;
                        DisplayInfo existing;
                        if (byName.TryGetValue(name, out existing)) {
                            existing.Primary = existing.Primary || isPrimary;
                            existing.Width = w;
                            existing.Height = h;
                            existing.Left = mi.rcMonitor.Left;
                            existing.Top = mi.rcMonitor.Top;
                        } else if (seen.Add(name)) {
                            var info = new DisplayInfo();
                            info.DeviceName = name;
                            info.Primary = isPrimary;
                            info.Width = w;
                            info.Height = h;
                            info.Left = mi.rcMonitor.Left;
                            info.Top = mi.rcMonitor.Top;
                            info.MonitorName = string.Empty;
                            info.AdapterName = string.Empty;
                            byName[name] = info;
                            result.Add(info);
                        }
                    }
                }
                return true;
            }, IntPtr.Zero);
        } catch {
            // Fall through to Screen.AllScreens if needed
        }

        if (result.Count == 0) {
            try {
                foreach (var s in Screen.AllScreens) {
                    string name = CleanDeviceName(s.DeviceName);
                    if (string.IsNullOrEmpty(name) || !seen.Add(name)) continue;
                    var info = new DisplayInfo();
                    info.DeviceName = name;
                    info.Primary = s.Primary;
                    info.Width = s.Bounds.Width;
                    info.Height = s.Bounds.Height;
                    info.Left = s.Bounds.Left;
                    info.Top = s.Bounds.Top;
                    info.MonitorName = string.Empty;
                    info.AdapterName = string.Empty;
                    result.Add(info);
                }
            } catch {
                // Ignore
            }
        }

        for (int i = 0; i < result.Count; i++) {
            PopulateNames(result[i], adapterMap);
        }

        return result;
    }

    public static string SerializeDisplaysJson(List<DisplayInfo> displays) {
        var parts = new List<string>(displays.Count);
        for (int i = 0; i < displays.Count; i++) {
            DisplayInfo d = displays[i];
            parts.Add(
                "{\"DeviceName\":\"" + JsonEscape(d.DeviceName) +
                "\",\"Primary\":" + (d.Primary ? "true" : "false") +
                ",\"MonitorName\":\"" + JsonEscape(d.MonitorName) +
                "\",\"AdapterName\":\"" + JsonEscape(d.AdapterName) +
                "\",\"Width\":" + d.Width +
                ",\"Height\":" + d.Height +
                ",\"Left\":" + d.Left +
                ",\"Top\":" + d.Top + "}"
            );
        }
        return "[" + string.Join(",", parts.ToArray()) + "]";
    }
}

public class GammaController {
    [DllImport("gdi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr CreateDC(string lpszDriver, string lpszDevice, string lpszOutput, IntPtr lpInitData);

    [DllImport("gdi32.dll")]
    private static extern bool DeleteDC(IntPtr hdc);

    [DllImport("gdi32.dll", SetLastError = true)]
    private static extern bool SetDeviceGammaRamp(IntPtr hdc, ref RAMP lpRamp);

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
    public struct RAMP {
        [MarshalAs(UnmanagedType.ByValArray, SizeConst = 256)]
        public ushort[] Red;
        [MarshalAs(UnmanagedType.ByValArray, SizeConst = 256)]
        public ushort[] Green;
        [MarshalAs(UnmanagedType.ByValArray, SizeConst = 256)]
        public ushort[] Blue;
    }

    public static RAMP BuildRamp(float gamma, bool clampIcmSafe) {
        var ramp = new RAMP { Red = new ushort[256], Green = new ushort[256], Blue = new ushort[256] };
        ramp.Red[0] = ramp.Green[0] = ramp.Blue[0] = 0;
        bool isIdentity = Math.Abs(gamma - 1.0f) <= 0.001f;
        ushort prevVal = 0;
        for (int i = 1; i < 256; i++) {
            double raw = Math.Pow(i / 255.0, 1.0 / gamma) * 65535.0 + 0.5;
            if (clampIcmSafe && !isIdentity) {
                int linear = i * 256;
                int minAllowed = Math.Max(0, linear - 32760);
                int maxAllowed = Math.Min(65535, linear + 32760);
                if (raw < minAllowed) raw = minAllowed;
                if (raw > maxAllowed) raw = maxAllowed;
            }
            int iv = (int)raw;
            if (iv < 0) iv = 0;
            if (iv > 65535) iv = 65535;
            if (clampIcmSafe && iv < prevVal) iv = prevVal;
            ushort uv = (ushort)iv;
            prevVal = uv;
            ramp.Red[i] = ramp.Green[i] = ramp.Blue[i] = uv;
        }
        return ramp;
    }

    public static bool SetGamma(float gamma, string screenDeviceName) {
        string unused;
        return SetGamma(gamma, screenDeviceName, out unused);
    }

    public static bool SetGamma(float gamma, string screenDeviceName, out string errorDetail) {
        errorDetail = string.Empty;
        if (float.IsNaN(gamma) || float.IsInfinity(gamma) || gamma <= 0.0f) {
            errorDetail = "INVALID_GAMMA";
            return false;
        }
        if (gamma < 0.2f) gamma = 0.2f;
        if (gamma > 4.5f) gamma = 4.5f;

        string cleaned = DisplayEnumerator.CleanDeviceName(screenDeviceName);
        bool isDefaultRequest = string.IsNullOrEmpty(cleaned) || string.Equals(cleaned, "default", StringComparison.OrdinalIgnoreCase);

        if (isDefaultRequest) {
            string primary = null;
            try {
                List<DisplayInfo> displays = DisplayEnumerator.GetDisplays();
                for (int i = 0; i < displays.Count; i++) {
                    if (displays[i].Primary) {
                        primary = displays[i].DeviceName;
                        break;
                    }
                }
                if (string.IsNullOrEmpty(primary) && displays.Count > 0) {
                    primary = displays[0].DeviceName;
                }
            } catch {
                // Fall through
            }
            if (string.IsNullOrEmpty(primary)) {
                try {
                    primary = DisplayEnumerator.CleanDeviceName(Screen.PrimaryScreen.DeviceName);
                } catch {
                    primary = "\\\\.\\DISPLAY1";
                }
            }
            cleaned = string.IsNullOrEmpty(primary) ? "\\\\.\\DISPLAY1" : primary;
        }

        IntPtr hdc = IntPtr.Zero;
        bool success = false;
        try {
            hdc = CreateDC(null, cleaned, null, IntPtr.Zero);
            if (hdc == IntPtr.Zero) {
                hdc = CreateDC(cleaned, null, null, IntPtr.Zero);
            }
            if (hdc == IntPtr.Zero) {
                hdc = CreateDC("DISPLAY", cleaned, null, IntPtr.Zero);
            }
            if (hdc == IntPtr.Zero && isDefaultRequest) {
                hdc = CreateDC("DISPLAY", null, null, IntPtr.Zero);
            }

            if (hdc == IntPtr.Zero) {
                int dcErr = Marshal.GetLastWin32Error();
                errorDetail = "CreateDC failed (err=" + dcErr + ", dev=" + cleaned + ")";
                return false;
            }

            RAMP ramp = BuildRamp(gamma, false);
            success = SetDeviceGammaRamp(hdc, ref ramp);

            if (!success && Math.Abs(gamma - 1.0f) > 0.001f) {
                ramp = BuildRamp(gamma, true);
                success = SetDeviceGammaRamp(hdc, ref ramp);
            }
            if (!success && gamma > 4.0f) {
                ramp = BuildRamp(4.0f, true);
                success = SetDeviceGammaRamp(hdc, ref ramp);
            }
            if (!success && gamma > 3.2f) {
                ramp = BuildRamp(3.2f, true);
                success = SetDeviceGammaRamp(hdc, ref ramp);
            }

            if (!success) {
                int lastErr = Marshal.GetLastWin32Error();
                errorDetail = "SetDeviceGammaRamp failed (err=" + lastErr + ", dev=" + cleaned + ")";
            }
        } finally {
            if (hdc != IntPtr.Zero) DeleteDC(hdc);
        }
        return success;
    }
}

public class ProcessStatusController {
    private const uint TH32CS_SNAPPROCESS = 0x00000002;
    private static readonly IntPtr INVALID_HANDLE_VALUE = new IntPtr(-1);

    private static readonly HashSet<string> TargetProcesses = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
        "rustclient.exe",
        "rust.exe",
        "easyanticheat.exe",
        "easyanticheat_eos.exe",
        "lghub_agent.exe",
        "razerappengine.exe",
        "razer synapse 3.exe",
        "rzdeviceengine.exe",
        "razersynapseservice.exe",
        "ngenuity2.exe",
        "ngenuity2helper.exe",
        "steelseriesgg.exe",
        "steelseriesengine.exe",
        "steelseriesprism.exe",
        "icue.exe",
        "logioptionsplus_agent.exe"
    };

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct PROCESSENTRY32W {
        public uint dwSize;
        public uint cntUsage;
        public uint th32ProcessID;
        public IntPtr th32DefaultHeapID;
        public uint th32ModuleID;
        public uint cntThreads;
        public uint th32ParentProcessID;
        public int pcPriClassBase;
        public uint dwFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)]
        public string szExeFile;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr CreateToolhelp32Snapshot(uint dwFlags, uint th32ProcessID);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, EntryPoint = "Process32FirstW", SetLastError = true)]
    private static extern bool Process32FirstW(IntPtr hSnapshot, ref PROCESSENTRY32W lppe);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, EntryPoint = "Process32NextW", SetLastError = true)]
    private static extern bool Process32NextW(IntPtr hSnapshot, ref PROCESSENTRY32W lppe);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool CloseHandle(IntPtr hObject);

    private static int ReadSteamRunningAppId() {
        try {
            using (RegistryKey key = Registry.CurrentUser.OpenSubKey(@"Software\Valve\Steam", false)) {
                if (key == null) return 0;
                object raw = key.GetValue("RunningAppID", 0);
                if (raw == null) return 0;
                if (raw is int) return Math.Max(0, (int)raw);
                if (raw is long) return (long)raw > 0 ? (int)Math.Min(int.MaxValue, (long)raw) : 0;
                int parsed;
                if (int.TryParse(raw.ToString(), out parsed) && parsed > 0) return parsed;
            }
        } catch {
            // Ignore registry lookup errors
        }
        return 0;
    }

    public static void Run() {
        var matched = new List<string>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        bool snapOk = false;

        IntPtr snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if (snapshot != IntPtr.Zero && snapshot != INVALID_HANDLE_VALUE) {
            try {
                var pe = new PROCESSENTRY32W();
                pe.dwSize = (uint)Marshal.SizeOf(typeof(PROCESSENTRY32W));
                if (Process32FirstW(snapshot, ref pe)) {
                    snapOk = true;
                    do {
                        string exe = DisplayEnumerator.CleanDeviceName(pe.szExeFile);
                        if (!string.IsNullOrEmpty(exe) && TargetProcesses.Contains(exe)) {
                            string lower = exe.ToLowerInvariant();
                            if (seen.Add(lower)) {
                                matched.Add(lower);
                            }
                        }
                    } while (Process32NextW(snapshot, ref pe));
                }
            } finally {
                CloseHandle(snapshot);
            }
        }

        int runningAppId = ReadSteamRunningAppId();
        var sb = new StringBuilder(128);
        sb.Append(snapOk ? "{\"ok\":true,\"runningAppId\":" : "{\"ok\":false,\"runningAppId\":");
        sb.Append(runningAppId);
        sb.Append(",\"matched\":[");
        for (int i = 0; i < matched.Count; i++) {
            if (i > 0) sb.Append(',');
            sb.Append('"');
            sb.Append(DisplayEnumerator.JsonEscape(matched[i]));
            sb.Append('"');
        }
        sb.Append("]}");
        Console.WriteLine(sb.ToString());
        Console.Out.Flush();
    }
}

public class RecycleBinController {
    private const uint SHERB_NOCONFIRMATION = 0x00000001;
    private const uint SHERB_NOPROGRESSUI = 0x00000002;
    private const uint SHERB_NOSOUND = 0x00000004;
    private const int E_UNEXPECTED = unchecked((int)0x8000FFFF);

    [StructLayout(LayoutKind.Sequential)]
    private struct SHQUERYRBINFO64 {
        public uint cbSize;
        public long i64Size;
        public long i64NumItems;
    }

    [StructLayout(LayoutKind.Sequential, Pack = 1)]
    private struct SHQUERYRBINFO32 {
        public uint cbSize;
        public long i64Size;
        public long i64NumItems;
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode, EntryPoint = "SHQueryRecycleBinW")]
    private static extern int SHQueryRecycleBin64(string pszRootPath, ref SHQUERYRBINFO64 pSHQueryRBInfo);

    [DllImport("shell32.dll", CharSet = CharSet.Unicode, EntryPoint = "SHQueryRecycleBinW")]
    private static extern int SHQueryRecycleBin32(string pszRootPath, ref SHQUERYRBINFO32 pSHQueryRBInfo);

    [DllImport("shell32.dll", CharSet = CharSet.Unicode, EntryPoint = "SHEmptyRecycleBinW")]
    private static extern int SHEmptyRecycleBin(IntPtr hwnd, string pszRootPath, uint dwFlags);

    public static int Query(out long sizeBytes, out long itemCount) {
        if (IntPtr.Size == 8) {
            var info = new SHQUERYRBINFO64();
            info.cbSize = (uint)Marshal.SizeOf(typeof(SHQUERYRBINFO64));
            int hr = SHQueryRecycleBin64(null, ref info);
            sizeBytes = hr == 0 ? info.i64Size : 0;
            itemCount = hr == 0 ? info.i64NumItems : 0;
            return hr;
        } else {
            var info = new SHQUERYRBINFO32();
            info.cbSize = (uint)Marshal.SizeOf(typeof(SHQUERYRBINFO32));
            int hr = SHQueryRecycleBin32(null, ref info);
            sizeBytes = hr == 0 ? info.i64Size : 0;
            itemCount = hr == 0 ? info.i64NumItems : 0;
            return hr;
        }
    }

    public static int Empty() {
        long sizeBytes;
        long itemCount;
        int qhr = Query(out sizeBytes, out itemCount);
        if (qhr == 0 && itemCount == 0 && sizeBytes == 0) {
            return 0;
        }
        int hr = SHEmptyRecycleBin(IntPtr.Zero, null, SHERB_NOCONFIRMATION | SHERB_NOPROGRESSUI | SHERB_NOSOUND);
        if (hr == 0 || hr == E_UNEXPECTED) {
            return 0;
        }
        return hr;
    }
}

public class WindowTrackerController {
    private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    private const int GWL_EXSTYLE = -20;
    private const int WS_EX_TRANSPARENT = 0x00000020;
    private const int WS_EX_TOOLWINDOW = 0x00000080;
    private const int WS_EX_LAYERED = 0x00080000;
    private const uint LWA_ALPHA = 0x00000002;
    private const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
    private const int DWMWA_CLOAKED = 14;
    private const int PROCESS_PER_MONITOR_DPI_AWARE = 2;

    [StructLayout(LayoutKind.Sequential)]
    private struct RECT {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [DllImport("user32.dll")]
    private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern int GetWindowLong(IntPtr hWnd, int nIndex);

    [DllImport("user32.dll")]
    private static extern bool GetLayeredWindowAttributes(IntPtr hWnd, out uint crKey, out byte bAlpha, out uint dwFlags);

    [DllImport("user32.dll")]
    private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetWindowTextLength(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern IntPtr GetShellWindow();

    [DllImport("user32.dll")]
    private static extern IntPtr GetDesktopWindow();

    [DllImport("user32.dll")]
    private static extern bool SetProcessDpiAwarenessContext(IntPtr dpiContext);

    [DllImport("user32.dll")]
    private static extern bool SetProcessDPIAware();

    [DllImport("shcore.dll")]
    private static extern int SetProcessDpiAwareness(int awareness);

    [DllImport("dwmapi.dll")]
    private static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out RECT pvAttribute, int cbAttribute);

    [DllImport("dwmapi.dll")]
    private static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

    private static readonly HashSet<string> IgnoredClasses = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
        "Progman",
        "WorkerW",
        "Shell_TrayWnd",
        "Shell_SecondaryTrayWnd",
        "Shell_InputSwitchTopLevelWindow",
        "NotifyIconOverflowWindow",
        "TaskListThumbnailWnd",
        "ApplicationManager_ImmersiveShellWindow",
        "ForegroundStaging",
        "MultitaskingViewFrame",
        "XamlExplorerHostIslandWindow",
        "TopLevelWindowForOverflowXamlIsland",
        "EdgeUiInputTopWndClass",
        "NativeHWNDHost",
        "Windows.UI.Composition.DesktopWindowContentBridge"
    };

    private static void EnablePerMonitorDpiAwareness() {
        try {
            // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4
            if (SetProcessDpiAwarenessContext(new IntPtr(-4))) {
                return;
            }
        } catch {
            // Fall through to Windows 8.1 / Vista APIs
        }

        try {
            if (SetProcessDpiAwareness(PROCESS_PER_MONITOR_DPI_AWARE) == 0) {
                return;
            }
        } catch {
            // Fall through to Vista API
        }

        try {
            SetProcessDPIAware();
        } catch {
            // Ignore
        }
    }

    public static HashSet<long> ParseExcludeCsv(string csv) {
        var result = new HashSet<long>();
        if (string.IsNullOrEmpty(csv)) return result;
        string[] parts = csv.Split(new char[] { ',', ';', ' ' }, StringSplitOptions.RemoveEmptyEntries);
        for (int i = 0; i < parts.Length; i++) {
            long val;
            if (long.TryParse(parts[i].Trim(), out val) && val != 0) {
                result.Add(val);
            }
        }
        return result;
    }

    public static string SnapshotJson(HashSet<long> excludedHwnds) {
        IntPtr shellHwnd = GetShellWindow();
        IntPtr desktopHwnd = GetDesktopWindow();
        var sb = new StringBuilder(2048);
        sb.Append('[');
        int zIndex = 0;
        var classBuf = new StringBuilder(256);
        int rectSize = Marshal.SizeOf(typeof(RECT));

        EnumWindows(delegate(IntPtr hWnd, IntPtr lParam) {
            if (hWnd == IntPtr.Zero || hWnd == shellHwnd || hWnd == desktopHwnd) {
                return true;
            }

            long hwndLong = hWnd.ToInt64();
            if (excludedHwnds != null && excludedHwnds.Contains(hwndLong)) {
                return true;
            }

            if (!IsWindowVisible(hWnd) || IsIconic(hWnd)) {
                return true;
            }

            int exStyle = GetWindowLong(hWnd, GWL_EXSTYLE);
            if ((exStyle & WS_EX_TOOLWINDOW) != 0) {
                return true;
            }
            if ((exStyle & WS_EX_LAYERED) != 0 && (exStyle & WS_EX_TRANSPARENT) != 0) {
                return true;
            }

            if ((exStyle & WS_EX_LAYERED) != 0) {
                uint crKey;
                byte alpha;
                uint flags;
                if (GetLayeredWindowAttributes(hWnd, out crKey, out alpha, out flags)) {
                    if ((flags & LWA_ALPHA) != 0 && alpha == 0) {
                        return true;
                    }
                }
            }

            int cloaked;
            if (DwmGetWindowAttribute(hWnd, DWMWA_CLOAKED, out cloaked, sizeof(int)) == 0 && cloaked != 0) {
                return true;
            }

            classBuf.Length = 0;
            int classLen = GetClassName(hWnd, classBuf, classBuf.Capacity);
            if (classLen > 0) {
                string cls = classBuf.ToString();
                if (IgnoredClasses.Contains(cls)) {
                    return true;
                }
                if (string.Equals(cls, "Windows.UI.Core.CoreWindow", StringComparison.OrdinalIgnoreCase)) {
                    if (GetWindowTextLength(hWnd) == 0) {
                        return true;
                    }
                }
            }

            RECT rect;
            if (DwmGetWindowAttribute(hWnd, DWMWA_EXTENDED_FRAME_BOUNDS, out rect, rectSize) != 0) {
                if (!GetWindowRect(hWnd, out rect)) {
                    return true;
                }
            }

            int width = rect.Right - rect.Left;
            int height = rect.Bottom - rect.Top;
            if (width < 80 || height < 50) {
                return true;
            }

            if (zIndex > 0) {
                sb.Append(',');
            }
            sb.Append("{\"hwnd\":\"");
            sb.Append(hwndLong);
            sb.Append("\",\"left\":");
            sb.Append(rect.Left);
            sb.Append(",\"top\":");
            sb.Append(rect.Top);
            sb.Append(",\"right\":");
            sb.Append(rect.Right);
            sb.Append(",\"bottom\":");
            sb.Append(rect.Bottom);
            sb.Append(",\"zIndex\":");
            sb.Append(zIndex);
            sb.Append('}');

            zIndex++;
            return true;
        }, IntPtr.Zero);

        sb.Append(']');
        return sb.ToString();
    }

    public static void RunOnce(string excludeCsv) {
        EnablePerMonitorDpiAwareness();
        var excluded = ParseExcludeCsv(excludeCsv);
        Console.WriteLine(SnapshotJson(excluded));
        Console.Out.Flush();
    }

    public static void WatchLoop(string[] args) {
        EnablePerMonitorDpiAwareness();

        int parentPid = 0;
        var excluded = new HashSet<long>();
        for (int i = 1; i < args.Length; i++) {
            if (args[i] == "--parent-pid" && i + 1 < args.Length) {
                int parsedPid;
                if (int.TryParse(args[i + 1], out parsedPid) && parsedPid > 0) {
                    parentPid = parsedPid;
                }
                i++;
            } else if (args[i] == "--exclude" && i + 1 < args.Length) {
                excluded = ParseExcludeCsv(args[i + 1]);
                i++;
            }
        }

        object syncLock = new object();
        int stopFlag = 0;
        bool forceEmit = true;

        Thread stdinThread = new Thread(delegate() {
            try {
                while (Thread.VolatileRead(ref stopFlag) == 0) {
                    string line = Console.In.ReadLine();
                    if (line == null) {
                        Interlocked.Exchange(ref stopFlag, 1);
                        break;
                    }
                    string trimmed = line.Trim();
                    if (trimmed.Length == 0) continue;
                    if (string.Equals(trimmed, "quit", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(trimmed, "exit", StringComparison.OrdinalIgnoreCase)) {
                        Interlocked.Exchange(ref stopFlag, 1);
                        break;
                    }
                    if (string.Equals(trimmed, "ping", StringComparison.OrdinalIgnoreCase)) {
                        lock (syncLock) {
                            forceEmit = true;
                        }
                        continue;
                    }
                    if (trimmed.StartsWith("exclude ", StringComparison.OrdinalIgnoreCase)) {
                        string csv = trimmed.Substring(8).Trim();
                        var nextExcluded = ParseExcludeCsv(csv);
                        lock (syncLock) {
                            excluded = nextExcluded;
                            forceEmit = true;
                        }
                    }
                }
            } catch {
                Interlocked.Exchange(ref stopFlag, 1);
            }
        });
        stdinThread.IsBackground = true;
        stdinThread.Start();

        var sw = Stopwatch.StartNew();
        long lastChangeMs = sw.ElapsedMilliseconds;
        long lastParentCheckMs = sw.ElapsedMilliseconds;
        string lastJson = null;

        while (Thread.VolatileRead(ref stopFlag) == 0) {
            long nowMs = sw.ElapsedMilliseconds;

            if (parentPid > 0 && (nowMs - lastParentCheckMs) >= 1000) {
                lastParentCheckMs = nowMs;
                try {
                    using (var parentProc = Process.GetProcessById(parentPid)) {
                        if (parentProc.HasExited) {
                            Interlocked.Exchange(ref stopFlag, 1);
                            break;
                        }
                    }
                } catch {
                    Interlocked.Exchange(ref stopFlag, 1);
                    break;
                }
            }

            HashSet<long> currentExcluded;
            bool shouldForce;
            lock (syncLock) {
                currentExcluded = new HashSet<long>(excluded);
                shouldForce = forceEmit;
                forceEmit = false;
            }

            string json = SnapshotJson(currentExcluded);
            if (shouldForce || !string.Equals(json, lastJson, StringComparison.Ordinal)) {
                lastJson = json;
                lastChangeMs = nowMs;
                try {
                    Console.Out.WriteLine(json);
                    Console.Out.Flush();
                } catch {
                    Interlocked.Exchange(ref stopFlag, 1);
                    break;
                }
            }

            // Adaptive polling: ~30 Hz (33ms) while windows are moving/changing, ~8 Hz (120ms) when idle
            int sleepMs = (nowMs - lastChangeMs) < 1200 ? 33 : 120;
            Thread.Sleep(sleepMs);
        }
    }
}

public class Program {
    public static void Main(string[] args) {
        if (args.Length == 0) return;
        string command = args[0];
        
        try {
            if (command == "gamma" && args.Length >= 3) {
                float val = 0;
                if (!float.TryParse(args[1], System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out val) ||
                    float.IsNaN(val) || float.IsInfinity(val)) {
                    Console.WriteLine("ERROR: INVALID_GAMMA");
                    return;
                }
                
                float gamma = 1.0f;
                if (val <= 0) {
                    gamma = 1.0f;
                } else if (val <= 10.0f) {
                    gamma = val;
                } else if (val <= 100.0f) {
                    // Map 0..100% to 1.0f .. 4.4f curve
                    gamma = 1.0f + (val / 100.0f) * 3.4f;
                } else {
                    Console.WriteLine("ERROR: GAMMA_OUT_OF_RANGE");
                    return;
                }
                if (float.IsNaN(gamma) || float.IsInfinity(gamma)) {
                    Console.WriteLine("ERROR: INVALID_GAMMA");
                    return;
                }
                
                string device = args[2] == "default" ? null : args[2];
                if (string.Equals(args[2], "all", StringComparison.OrdinalIgnoreCase)) {
                    List<DisplayInfo> allDisplays = DisplayEnumerator.GetDisplays();
                    bool anyOk = false;
                    string lastErr = string.Empty;
                    for (int i = 0; i < allDisplays.Count; i++) {
                        string errDetail;
                        if (GammaController.SetGamma(gamma, allDisplays[i].DeviceName, out errDetail)) {
                            anyOk = true;
                        } else if (!string.IsNullOrEmpty(errDetail)) {
                            lastErr = errDetail;
                        }
                    }
                    if (!anyOk && allDisplays.Count == 0) {
                        string errDetail;
                        anyOk = GammaController.SetGamma(gamma, null, out errDetail);
                        if (!anyOk) lastErr = errDetail;
                    }
                    Console.WriteLine(anyOk ? "OK" : (string.IsNullOrEmpty(lastErr) ? "ERROR" : ("ERROR: " + lastErr)));
                } else {
                    string errDetail;
                    bool res = GammaController.SetGamma(gamma, device, out errDetail);
                    Console.WriteLine(res ? "OK" : (string.IsNullOrEmpty(errDetail) ? "ERROR" : ("ERROR: " + errDetail)));
                }
            } else if (command == "reset" && args.Length >= 2) {
                if (args[1] == "all") {
                    bool allRes = true;
                    List<DisplayInfo> allDisplays = DisplayEnumerator.GetDisplays();
                    if (allDisplays.Count > 0) {
                        for (int i = 0; i < allDisplays.Count; i++) {
                            if (!GammaController.SetGamma(1.0f, allDisplays[i].DeviceName)) allRes = false;
                        }
                    } else {
                        foreach (var s in Screen.AllScreens) {
                            if (!GammaController.SetGamma(1.0f, s.DeviceName)) allRes = false;
                        }
                    }
                    Console.WriteLine(allRes ? "OK" : "ERROR");
                } else {
                    string device = args[1] == "default" ? null : args[1];
                    string errDetail;
                    bool res = GammaController.SetGamma(1.0f, device, out errDetail);
                    Console.WriteLine(res ? "OK" : (string.IsNullOrEmpty(errDetail) ? "ERROR" : ("ERROR: " + errDetail)));
                }
            } else if (command == "displays") {
                List<DisplayInfo> displays = DisplayEnumerator.GetDisplays();
                Console.WriteLine(DisplayEnumerator.SerializeDisplaysJson(displays));
            } else if (command == "process-status") {
                ProcessStatusController.Run();
            } else if (command == "recycle-info") {
                long sizeBytes;
                long itemCount;
                int hr = RecycleBinController.Query(out sizeBytes, out itemCount);
                if (hr == 0) {
                    Console.WriteLine("{\"sizeBytes\":" + sizeBytes + ",\"itemCount\":" + itemCount + "}");
                } else {
                    Console.WriteLine("{\"sizeBytes\":0,\"itemCount\":0,\"error\":\"HRESULT 0x" + hr.ToString("X8") + "\"}");
                }
            } else if (command == "recycle-empty") {
                int hr = RecycleBinController.Empty();
                if (hr == 0) {
                    Console.WriteLine("OK");
                } else {
                    Console.WriteLine("ERROR: 0x" + hr.ToString("X8"));
                }
            } else if (command == "windows") {
                string excludeCsv = args.Length >= 2 ? args[1] : null;
                WindowTrackerController.RunOnce(excludeCsv);
            } else if (command == "watch-windows") {
                WindowTrackerController.WatchLoop(args);
            }
        } catch (Exception ex) {
            Console.WriteLine("EXCEPTION: " + ex.Message);
        }
    }
}
