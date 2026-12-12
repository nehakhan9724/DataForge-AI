import { readSession, googleClientId } from '@/lib/session';
import Shell from '@/components/Shell';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const user = await readSession();
  return <Shell initialUser={user} clientId={googleClientId()} devLogin={process.env.VDA_DEV_LOGIN === '1' && !process.env.K_SERVICE} />;
}
