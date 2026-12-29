/**
 * Results-PDF header preview (Story 2.6, slice 2/2 — FR-11). Renders the
 * header on an A4-width paper surface using ONLY `PDF_HEADER_LAYOUT` tokens
 * and a `PdfHeaderViewModel` from `buildPdfHeaderViewModel`, so the admin
 * preview and Epic 7's results PDF template share one layout source of truth.
 *
 * Empty optional fields are omitted entirely (no blank placeholders / broken
 * image). With no lab name yet, the muted placeholder "Nombre del
 * laboratorio" is shown so the live preview still has a starting point; after
 * saving, `labName` is required so the persisted preview shows real text.
 */
import {
  PDF_HEADER_LAB_NAME_PLACEHOLDER,
  PDF_HEADER_LAYOUT as L,
  type PdfHeaderViewModel,
} from "../pdf-header-layout";

export interface PdfHeaderPreviewProps {
  header: PdfHeaderViewModel;
  /** Data URL (or object URL) for the logo; ignored when `header.hasLogo` is false. */
  logoSrc: string | null;
}

export function PdfHeaderPreview({ header, logoSrc }: PdfHeaderPreviewProps) {
  const showLogo = header.hasLogo && Boolean(logoSrc);

  return (
    <div
      data-testid="pdf-header-preview"
      style={{
        width: L.pageWidthPx,
        maxWidth: "100%",
        boxSizing: "border-box",
        padding: L.pagePaddingPx,
        backgroundColor: L.paper,
        color: L.text,
        fontFamily: L.fontFamily,
        boxShadow: "0 2px 12px rgba(13, 27, 54, 0.12)",
        borderRadius: 4,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: L.columnGapPx,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 16,
            minWidth: 0,
          }}
        >
          {showLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logoSrc!}
              alt="Logo del laboratorio"
              style={{
                height: L.logoHeightPx,
                maxWidth: L.logoMaxWidthPx,
                objectFit: "contain",
                objectPosition: "left top",
                flexShrink: 0,
              }}
            />
          ) : null}
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: L.labNameFontSizePx,
                fontWeight: 800,
                lineHeight: L.lineHeight,
                letterSpacing: "-0.01em",
                color: header.labName ? L.navy : L.muted,
              }}
            >
              {header.labName || PDF_HEADER_LAB_NAME_PLACEHOLDER}
            </div>
            {header.addressLines.map((line, index) => (
              <div
                key={`address-${index}`}
                style={{
                  fontSize: L.bodyFontSizePx,
                  lineHeight: L.lineHeight,
                  marginTop: index === 0 ? 6 : 0,
                }}
              >
                {line}
              </div>
            ))}
            {header.phone ? (
              <div
                style={{
                  fontSize: L.bodyFontSizePx,
                  lineHeight: L.lineHeight,
                  marginTop: 4,
                }}
              >
                Tel. {header.phone}
              </div>
            ) : null}
          </div>
        </div>

        {header.responsibleName || header.responsibleLicense ? (
          <div
            data-testid="pdf-header-responsible"
            style={{ textAlign: "right", flexShrink: 0, maxWidth: 220 }}
          >
            <div
              style={{
                fontSize: L.captionFontSizePx,
                fontWeight: 700,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                color: L.muted,
              }}
            >
              Responsable sanitario
            </div>
            {header.responsibleName ? (
              <div
                style={{
                  fontSize: L.bodyFontSizePx,
                  fontWeight: 700,
                  color: L.navy,
                  marginTop: 4,
                }}
              >
                {header.responsibleName}
              </div>
            ) : null}
            {header.responsibleLicense ? (
              <div style={{ fontSize: L.bodyFontSizePx }}>
                Céd. prof. {header.responsibleLicense}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <div
        aria-hidden="true"
        style={{
          height: 2,
          backgroundColor: L.navy,
          marginTop: 16,
          marginBottom: header.legalCaptionLines.length > 0 ? 12 : 0,
        }}
      />

      {header.legalCaptionLines.length > 0 ? (
        <div data-testid="pdf-header-legal-captions">
          {header.legalCaptionLines.map((line, index) => (
            <div
              key={`legal-${index}`}
              style={{
                fontSize: L.captionFontSizePx,
                lineHeight: L.lineHeight,
                color: L.muted,
              }}
            >
              {line}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
