import "./globals.css";

export const metadata = { title: "Recenzii", description: "Colectează recenzii și răspunde-le rapid" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (<html lang="ro"><body><main>{children}</main></body></html>);
}
