# Extra trusted CAs

Firefox (and so Camoufox) uses its own trust store and ignores the OS one on Linux. Every `*.crt`/`*.pem` here is
written into the Camoufox bundle's `distribution/policies.json` (`Certificates.Install`) before each browser launch,
see `lib/trusted-certs.js`. Point `CAMOFOX_TRUSTED_CERTS_DIR` elsewhere, or set it to `0` to turn this off.

Russian Trusted CA (Ministry of Digital Development, Russia), used by banks (T-Bank `securepay.tinkoff.ru`, Sber) and
government sites. Source: https://gu-st.ru/content/lending/ (the official download links on gosuslugi.ru).

| File | Subject | Valid until | SHA-256 |
|------|---------|-------------|---------|
| `russian-trusted-root-ca.crt` | Russian Trusted Root CA | 2032-02-27 | `D2:6D:2D:02:31:B7:C3:9F:92:CC:73:85:12:BA:54:10:35:19:E4:40:5D:68:B5:BD:70:3E:97:88:CA:8E:CF:31` |
| `russian-trusted-sub-ca.crt` | Russian Trusted Sub CA | 2027-03-06 | `BB:BD:E2:10:3E:79:0B:99:9E:C6:2B:D0:3C:F6:25:A5:A2:E7:C3:16:E1:0A:FE:6A:49:0E:ED:EA:D8:B3:FD:9B` |
| `russian-trusted-sub-ca-2024.crt` | Russian Trusted Sub CA (2024) | 2029-07-19 | `21:55:78:50:36:C9:00:DB:B5:F1:BB:2A:15:69:C8:0C:55:59:5B:D6:BF:94:86:7A:29:BB:DD:BC:7D:88:A3:F2` |

Check a file: `openssl x509 -in <file> -noout -subject -enddate -fingerprint -sha256`.
