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

public class GammaController {
    [DllImport("gdi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr CreateDC(string lpszDriver, string lpszDevice, string lpszOutput, IntPtr lpInitData);
    
    [DllImport("gdi32.dll")]
    private static extern bool DeleteDC(IntPtr hdc);

    [DllImport("gdi32.dll")]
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

    public static bool SetGamma(float gamma, string screenDeviceName) {
        if (float.IsNaN(gamma) || float.IsInfinity(gamma) || gamma <= 0.0f) {
            return false;
        }
        if (gamma < 0.2f) gamma = 0.2f;
        if (gamma > 4.5f) gamma = 4.5f;
        if (string.IsNullOrEmpty(screenDeviceName) || screenDeviceName == "default") {
            try {
                screenDeviceName = Screen.PrimaryScreen.DeviceName;
            } catch {
                screenDeviceName = "\\\\.\\DISPLAY1";
            }
        }
        var ramp = new RAMP { Red = new ushort[256], Green = new ushort[256], Blue = new ushort[256] };
        for (int i = 1; i < 256; i++) {
            double value = Math.Min(65535, Math.Pow(i / 255.0, 1.0 / gamma) * 65535.0 + 0.5);
            ramp.Red[i] = ramp.Green[i] = ramp.Blue[i] = (ushort)value;
        }
        IntPtr hdc = IntPtr.Zero;
        bool success = false;
        try {
            if (!string.IsNullOrEmpty(screenDeviceName)) {
                hdc = CreateDC(null, screenDeviceName, null, IntPtr.Zero);
            }
            if (hdc == IntPtr.Zero) {
                hdc = CreateDC("DISPLAY", screenDeviceName, null, IntPtr.Zero);
            }
            if (hdc == IntPtr.Zero) {
                hdc = CreateDC("DISPLAY", null, null, IntPtr.Zero);
            }
            if (hdc != IntPtr.Zero) {
                success = SetDeviceGammaRamp(hdc, ref ramp);
            }
        } finally {
            if (hdc != IntPtr.Zero) DeleteDC(hdc);
        }
        return success;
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
                bool res = GammaController.SetGamma(gamma, device);
                Console.WriteLine(res ? "OK" : "ERROR");
            } else if (command == "reset" && args.Length >= 2) {
                if (args[1] == "all") {
                    bool allRes = true;
                    foreach (var s in Screen.AllScreens) {
                        if (!GammaController.SetGamma(1.0f, s.DeviceName)) allRes = false;
                    }
                    Console.WriteLine(allRes ? "OK" : "ERROR");
                } else {
                    string device = args[1] == "default" ? null : args[1];
                    bool res = GammaController.SetGamma(1.0f, device);
                    Console.WriteLine(res ? "OK" : "ERROR");
                }
            } else if (command == "displays") {
                var screens = new List<string>();
                foreach (var s in Screen.AllScreens) {
                    screens.Add("{\"DeviceName\":\"" + s.DeviceName.Replace("\\", "\\\\") + "\",\"Primary\":" + (s.Primary ? "true" : "false") + "}");
                }
                Console.WriteLine("[" + string.Join(",", screens.ToArray()) + "]");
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
