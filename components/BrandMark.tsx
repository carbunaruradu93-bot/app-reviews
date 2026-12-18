import Link from "next/link";
import { APP_NAME, BRAND_LOGO_SRC } from "@/lib/site-config";

// Semnul provizoriu: pătrat rotunjit în culoarea de accent + stea geometrică.
// Același desen ca app/icon.svg. Culorile vin din variabilele CSS, deci urmează tema.
export function BrandGlyph({ size = 28 }: { size?: number }) {
  if (BRAND_LOGO_SRC) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={BRAND_LOGO_SRC} alt="" width={size} height={size} className="brand-glyph-img" />;
  }
  return (
    <span className="brand-glyph" style={{ width: size, height: size }} aria-hidden="true">
      <svg width={Math.round(size * 0.6)} height={Math.round(size * 0.6)} viewBox="0 0 24 24">
        <path fill="currentColor" d="M12 2.6l2.9 5.88 6.5.95-4.7 4.58 1.11 6.47L12 17.43l-5.81 3.05 1.11-6.47-4.7-4.58 6.5-.95z" />
      </svg>
    </span>
  );
}

// Numele, cu cratima evidențiată discret în culoarea de accent („e-Kudos”)
export function BrandName() {
  const i = APP_NAME.indexOf("-");
  if (i < 0) return <span className="brand-name">{APP_NAME}</span>;
  return (
    <span className="brand-name">
      {APP_NAME.slice(0, i)}<span className="brand-dash">-</span>{APP_NAME.slice(i + 1)}
    </span>
  );
}

// Semn + nume, ca link spre „/” (sau text simplu cu href={null}); onClick poate opri navigarea
export default function BrandMark({ href = "/", size = 28, onClick }: {
  href?: string | null; size?: number; onClick?: (e: React.MouseEvent<HTMLAnchorElement>) => void;
}) {
  const inner = <><BrandGlyph size={size} /><BrandName /></>;
  if (href === null) return <span className="wordmark" aria-label={APP_NAME}>{inner}</span>;
  return <Link href={href} className="wordmark" aria-label={APP_NAME} onClick={onClick}>{inner}</Link>;
}
