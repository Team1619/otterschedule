import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md space-y-3 px-4 py-16 text-center">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="text-muted-foreground">It doesn&apos;t exist, or you don&apos;t have access to it.</p>
      <Link href="/" className="text-primary underline">
        Go home
      </Link>
    </main>
  );
}
