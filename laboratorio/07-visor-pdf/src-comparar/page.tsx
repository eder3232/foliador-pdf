import Link from "next/link";
// EXPERIMENTO TEMPORAL (ADR 0002)
export default function Page() {
  return (
    <ul style={{ padding: 24, fontFamily: "system-ui" }}>
      <li><Link href="/comparar/pdfjs">pdfjs-dist directo</Link></li>
      <li><Link href="/comparar/react-pdf">react-pdf</Link></li>
    </ul>
  );
}
