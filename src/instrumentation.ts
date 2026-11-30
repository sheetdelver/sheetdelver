/**
 * Next.js Node server hook. Used to stamp the shell-observed client address
 * before rewrites proxy `/api/admin` to Core. The Edge runtime has no TCP
 * peer, so it is intentionally a no-op.
 */
export async function register(): Promise<void> {
    if (process.env.NEXT_RUNTIME !== 'nodejs') return;
    const { installShellClientAddressStamp } = await import(
        './server/security/shellClientAddressStamp'
    );
    installShellClientAddressStamp();
}
