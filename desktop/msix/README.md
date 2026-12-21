# Microsoft Store MSIX package

The desktop UI is packaged as an unsigned `.msix` for Microsoft Store
submission. Partner Center re-signs Store MSIX packages with a Microsoft
certificate after certification, so no local code-signing certificate is
needed for this path.

The package layout contains:

- `App/llm-admin-win_x64.exe` — Neutralino runtime
- `App/llm-gateway.exe` — Bun-compiled gateway
- `App/resources.neu` — bundled UI
- `App/public/` — optional public assets
- `Assets/*` — Store logos
- `AppxManifest.xml` — generated from `AppxManifest.template.xml`

## Identity values

The manifest identity values must match the app identity shown in Partner
Center (Product management → Product identity):

| GitHub Actions variable | Partner Center field |
| --- | --- |
| `MSIX_IDENTITY_NAME` | Package/Identity/Name |
| `MSIX_PUBLISHER` | Package/Identity/Publisher |
| `MSIX_PUBLISHER_DISPLAY_NAME` | Package/Properties/PublisherDisplayName |
| `MSIX_DISPLAY_NAME` | Display name (optional, defaults to `LLM Admin`) |
| `MSIX_DESCRIPTION` | Description (optional, defaults to `LLM Admin`) |

If variables are not configured, the build script falls back to placeholder
values (`LLMAdmin.LLMAdmin` / `CN=LLM Admin`) for pipeline verification; a
package with those values will not match a real Partner Center identity.

## Local layout check

```bash
node scripts/package-msix.mjs \
  --stage-only \
  --dist-dir desktop/dist/llm-admin \
  --output desktop/dist/llm-admin/llm-admin_1.0.1_x64.msix \
  --version 1.0.1
```

On Windows the script locates `MakeAppx.exe` from the Windows SDK (or
`MAKEAPPX_PATH`) and produces the unsigned `.msix` artifact.
