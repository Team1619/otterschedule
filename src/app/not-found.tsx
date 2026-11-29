import { LinkButton } from "@/components/m3";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center gap-4 px-4 py-16 text-center">
      <h1 className="text-headline-m text-on-surface">Page not found</h1>
      <p className="text-body-l text-on-surface-variant">It doesn&apos;t exist, or you don&apos;t have access to it.</p>
      <LinkButton href="/" variant="tonal" icon="home">
        Go home
      </LinkButton>
    </main>
  );
}
