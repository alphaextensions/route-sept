import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Route Sept",
  description: "Preparation for TCF Canada.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        {children}
        <footer className="p-4 text-center text-sm">
          Independent. Not affiliated with France Éducation international or the Government of Canada. Not immigration
          advice.
        </footer>
      </body>
    </html>
  );
}
