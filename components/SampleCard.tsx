"use client";
import { useI18n } from "@/lib/i18n";
import { SAMPLE_QR_PATH, SAMPLE_QR_SIZE } from "@/lib/sample-qr";
import { GoogleG, MessageIcon, QrIcon, StarIcon } from "./icons";

// Colțul de vizor de pe cardul QR (vezi app/dashboard/print): singurul detaliu de semnătură al paginilor publice
export const CornerMark = ({ className = "corner" }: { className?: string }) => (
  <svg className={className} viewBox="0 0 12 12" aria-hidden="true">
    <path d="M1 11V4a3 3 0 0 1 3-3h7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

// Cardul de pe tejghea, ca exemplu: stilul „Clasic” al cardului de print (aceleași clase .qc, alb în ambele teme).
// Ilustrativ, deci ascuns cititoarelor de ecran; textul din pagină spune același lucru.
export default function SampleCard() {
  const { t } = useI18n();
  const steps = [QrIcon, StarIcon, MessageIcon];
  return (
    <div className="sample-card" aria-hidden="true">
      <div className="qc" data-look="classic">
        <div className="qc-frame">
          <div className="qc-top">
            <p className="qc-name" data-size="md">{t.site.previewBiz}</p>
            <div className="qc-stars">{[1, 2, 3, 4, 5].map((n) => <StarIcon key={n} />)}</div>
            <p className="qc-headline" data-size="md">{t.printHeadlines[0]}</p>
          </div>
          <div className="qc-body">
            <p className="qc-sub">{t.printCta2}</p>
            <div className="qc-qrslot">
              <div className="qc-qrbox">
                {["tl", "tr", "bl", "br"].map((c) => <CornerMark key={c} className={`qc-corner ${c}`} />)}
                <svg viewBox={`0 0 ${SAMPLE_QR_SIZE} ${SAMPLE_QR_SIZE}`} shapeRendering="crispEdges">
                  <path fill="#fff" d={`M0 0h${SAMPLE_QR_SIZE}v${SAMPLE_QR_SIZE}H0z`} /><path fill="#000" d={SAMPLE_QR_PATH} />
                </svg>
                <span className="qc-pill">{t.printScanPill}</span>
              </div>
            </div>
            <ol className="qc-steps">
              {t.printSteps.map((label, i) => {
                const Icon = steps[i];
                return <li key={i}><Icon /><span>{i + 1}. {label}</span></li>;
              })}
            </ol>
            <p className="qc-foot">{t.printFoot}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

// Pagina de notare după o notă de 2★: invitația și butonul Google sunt aceleași ca la 5★ (fără review gating),
// cu textele reale din /r/[slug]
export function SamplePhone() {
  const { t } = useI18n();
  return (
    <div className="sample-phone" aria-hidden="true">
      <p className="sp-title">{t.site.previewQ}</p>
      <div className="sp-stars">{[1, 2, 3, 4, 5].map((n) => <StarIcon key={n} size={30} className={n <= 2 ? "on" : ""} />)}</div>
      <p className="sp-label">{t.ratingLabels[1]}</p>
      <p className="sp-invite">{t.googleInvite}</p>
      <span className="sp-google"><i><GoogleG size={16} /></i>{t.leaveGoogle}</span>
      <p className="sp-ask">{t.whatBetter}</p>
      <p className="sp-msg">{t.site.previewMsg}</p>
    </div>
  );
}
