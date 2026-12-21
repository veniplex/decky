using System;
using System.Runtime.InteropServices;
using System.Security.Cryptography.X509Certificates;

namespace DeckSetup
{
    /// <summary>Checks the signature of a program like Windows does.</summary>
    static class Signature
    {
        public static bool IsMicrosoft(string file)
        {
            if (!IsValid(file)) return false;
            using var signer = new X509Certificate2(X509Certificate.CreateFromSignedFile(file));
            return signer.GetNameInfo(X509NameType.SimpleName, false) == "Microsoft Corporation" || signer.Subject.Contains("O=Microsoft Corporation,");
        }

        static bool IsValid(string file)
        {
            var info = new FileInfo { Size = Marshal.SizeOf(typeof(FileInfo)), Path = file };
            var pointer = Marshal.AllocHGlobal(info.Size);
            try
            {
                Marshal.StructureToPtr(info, pointer, false);
                // no window, check the whole chain for withdrawn certificates, a file, no state kept
                var data = new Data { Size = Marshal.SizeOf(typeof(Data)), Ui = 2, Revocation = 1, Choice = 1, File = pointer };
                var action = new Guid("00AAC56B-CD44-11d0-8CC2-00C04FC295EE"); // WINTRUST_ACTION_GENERIC_VERIFY_V2
                return WinVerifyTrust(new IntPtr(-1), ref action, ref data) == 0;
            }
            finally { Marshal.DestroyStructure(pointer, typeof(FileInfo)); Marshal.FreeHGlobal(pointer); }
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct FileInfo { public int Size; [MarshalAs(UnmanagedType.LPWStr)] public string Path; public IntPtr Handle, Subject; }
        [StructLayout(LayoutKind.Sequential)] struct Data { public int Size; public IntPtr Policy, Sip; public int Ui, Revocation, Choice; public IntPtr File; public int State; public IntPtr StateData, Url; public int Flags, Context; public IntPtr Settings; }
        [DllImport("wintrust", CharSet = CharSet.Unicode)] static extern int WinVerifyTrust(IntPtr window, ref Guid action, ref Data data);
    }
}
