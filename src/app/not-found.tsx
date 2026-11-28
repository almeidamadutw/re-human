import Link from "next/link";

export default function NotFound() {
  return (
    <main style={{ margin: "4rem auto", padding: "0 1.5rem", maxWidth: "42rem" }}>
      <h1>Página indisponível</h1>
      <p>Confira o endereço ou volte ao início para abrir uma área disponível para você.</p>
      <Link href="/">&larr; Voltar ao início</Link>
    </main>
  );
}
