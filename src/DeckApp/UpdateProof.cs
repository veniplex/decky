using System.Formats.Asn1;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.Json;

namespace DeckApp;

/// <summary>
/// Checks the proof that GitHub built a file from the code of a repository, the same one "gh attestation verify" looks at.
/// GitHub gets a certificate for a few minutes that names the repository and the workflow, and signs the checksum of the file with it.
/// Not checked is the public log of all these signatures, because nobody gets such a certificate without running the workflow.
/// </summary>
static class UpdateProof
{
    // The authority behind these certificates (Sigstore). When it gets new ones, updates cannot be checked until they are here: gh attestation trusted-root.
    const string Between = "MIICGjCCAaGgAwIBAgIUALnViVfnU0brJasmRkHrn/UnfaQwCgYIKoZIzj0EAwMwKjEVMBMGA1UEChMMc2lnc3RvcmUuZGV2MREwDwYDVQQDEwhzaWdzdG9yZTAeFw0yMjA0MTMyMDA2MTVaFw0zMTEwMDUxMzU2NThaMDcxFTATBgNVBAoTDHNpZ3N0b3JlLmRldjEeMBwGA1UEAxMVc2lnc3RvcmUtaW50ZXJtZWRpYXRlMHYwEAYHKoZIzj0CAQYFK4EEACIDYgAE8RVS/ysH+NOvuDZyPIZtilgUF9NlarYpAd9HP1vBBH1U5CV77LSS7s0ZiH4nE7Hv7ptS6LvvR/STk798LVgMzLlJ4HeIfF3tHSaexLcYpSASr1kS0N/RgBJz/9jWCiXno3sweTAOBgNVHQ8BAf8EBAMCAQYwEwYDVR0lBAwwCgYIKwYBBQUHAwMwEgYDVR0TAQH/BAgwBgEB/wIBADAdBgNVHQ4EFgQU39Ppz1YkEZb5qNjpKFWixi4YZD8wHwYDVR0jBBgwFoAUWMAeX5FFpWapesyQoZMi0CrFxfowCgYIKoZIzj0EAwMDZwAwZAIwPCsQK4DYiZYDPIaDi5HFKnfxXx6ASSVmERfsynYBiX2X6SJRnZU84/9DZdnFvvxmAjBOt6QpBlc4J/0DxvkTCqpclvziL6BCCPnjdlIB3Pu3BxsPmygUY7Ii2zbdCdliiow=";
    const string Root = "MIIB9zCCAXygAwIBAgIUALZNAPFdxHPwjeDloDwyYChAO/4wCgYIKoZIzj0EAwMwKjEVMBMGA1UEChMMc2lnc3RvcmUuZGV2MREwDwYDVQQDEwhzaWdzdG9yZTAeFw0yMTEwMDcxMzU2NTlaFw0zMTEwMDUxMzU2NThaMCoxFTATBgNVBAoTDHNpZ3N0b3JlLmRldjERMA8GA1UEAxMIc2lnc3RvcmUwdjAQBgcqhkjOPQIBBgUrgQQAIgNiAAT7XeFT4rb3PQGwS4IajtLk3/OlnpgangaBclYpsYBr5i+4ynB07ceb3LP0OIOZdxexX69c5iVuyJRQ+Hz05yi+UF3uBWAlHpiS5sh0+H2GHE7SXrk1EC5m1Tr19L9gg92jYzBhMA4GA1UdDwEB/wQEAwIBBjAPBgNVHRMBAf8EBTADAQH/MB0GA1UdDgQWBBRYwB5fkUWlZql6zJChkyLQKsXF+jAfBgNVHSMEGDAWgBRYwB5fkUWlZql6zJChkyLQKsXF+jAKBggqhkjOPQQDAwNpADBmAjEAj1nHeXZp+13NWBNa+EDsDP8G1WWg1tCMWP/WHPqpaVo0jhsweNFZgSs0eE7wYI4qAjEA2WB9ot98sIkoF3vZYdd3/VtWB5b9TNMea7Ix/stJ5TfcLLeABLE4BNJOsQ4vnBHJ";
    const string Issuer = "1.3.6.1.4.1.57264.1.8", GitHub = "https://token.actions.githubusercontent.com", OtherNames = "2.5.29.17", CodeSigning = "1.3.6.1.5.5.7.3.3";

    /// <summary>Throws when the proof is not about this file or not from this workflow.</summary>
    /// <param name="bundle">The file of the proof, which lies next to the setup in the release.</param>
    /// <param name="hash">SHA-256 of the file.</param>
    /// <param name="workflow">Such as https://github.com/owner/name/.github/workflows/release.yml@refs/heads/main.</param>
    public static void Check(string bundle, string hash, string workflow)
    {
        static void Need(bool ok, string problem) { if (!ok) throw new CryptographicException(problem); }

        using var json = JsonDocument.Parse(bundle);
        using var signer = X509CertificateLoader.LoadCertificate(json.RootElement.GetProperty("verificationMaterial").GetProperty("certificate").GetProperty("rawBytes").GetBytesFromBase64());
        using var between = X509CertificateLoader.LoadCertificate(Convert.FromBase64String(Between));
        using var root = X509CertificateLoader.LoadCertificate(Convert.FromBase64String(Root));
        using var chain = new X509Chain();
        chain.ChainPolicy.TrustMode = X509ChainTrustMode.CustomRootTrust;
        chain.ChainPolicy.CustomTrustStore.Add(root);
        chain.ChainPolicy.ExtraStore.Add(between);
        chain.ChainPolicy.ApplicationPolicy.Add(new Oid(CodeSigning));
        chain.ChainPolicy.RevocationMode = X509RevocationMode.NoCheck; // it is only valid for minutes
        chain.ChainPolicy.DisableCertificateDownloads = true;
        chain.ChainPolicy.VerificationTime = signer.NotBefore.AddMinutes(1);
        Need(chain.Build(signer), "The certificate is not from Sigstore: " + string.Join(" ", chain.ChainStatus.Select(s => s.StatusInformation.Trim())));
        Need(signer.Extensions[Issuer] is { } issuer && AsnDecoder.ReadCharacterString(issuer.RawData, AsnEncodingRules.DER, UniversalTagNumber.UTF8String, out _) == GitHub, "The certificate is not for GitHub");
        Need(signer.Extensions[OtherNames] is { } names && new AsnReader(names.RawData, AsnEncodingRules.DER).ReadSequence().ReadCharacterString(UniversalTagNumber.IA5String, new Asn1Tag(TagClass.ContextSpecific, 6)) == workflow, "The certificate is for another workflow");

        var envelope = json.RootElement.GetProperty("dsseEnvelope");
        var type = envelope.GetProperty("payloadType").GetString()!;
        var payload = envelope.GetProperty("payload").GetBytesFromBase64();
        byte[] signed = [.. Encoding.UTF8.GetBytes($"DSSEv1 {Encoding.UTF8.GetByteCount(type)} {type} {payload.Length} "), .. payload];
        using var key = signer.GetECDsaPublicKey();
        Need(key?.VerifyData(signed, envelope.GetProperty("signatures")[0].GetProperty("sig").GetBytesFromBase64(), HashAlgorithmName.SHA256, DSASignatureFormat.Rfc3279DerSequence) == true, "The signature is wrong");

        using var statement = JsonDocument.Parse(payload);
        Need(type == "application/vnd.in-toto+json" && statement.RootElement.GetProperty("predicateType").GetString()?.StartsWith("https://slsa.dev/provenance/") == true, "It is another kind of proof");
        Need(statement.RootElement.GetProperty("subject").EnumerateArray().Any(s => s.GetProperty("digest").GetProperty("sha256").GetString() == hash), "The proof is for another file");
    }
}
