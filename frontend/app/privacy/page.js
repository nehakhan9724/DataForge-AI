import LegalPage from '@/components/LegalPage';

export const metadata = { title: 'Privacy — Visual Data' };

export default function Privacy() {
  return (
    <LegalPage title="Privacy policy" updated="25 November 2026">
      <p>Visual Data turns files and text you provide into structured fields and tables. This page explains what we handle and why.</p>
      <h2>Google sign-in</h2>
      <p>When you sign in with Google we receive your name, email address and profile photo. We use them only to show who is signed in and to apply a fair-use limit per account. We do not request access to your Gmail, Drive or any other Google data.</p>
      <h2>Your files and text</h2>
      <ul>
        <li>The text of your file, or page images for scans and photos, is sent to Groq, which runs open-weight AI models, to be read. The result is returned to you.</li>
        <li>We do not store your files, text or results on our servers. Results stay in your browser tab until you close it.</li>
      </ul>
      <h2>Cookies</h2>
      <p>We set one essential cookie that keeps you signed in for up to 7 days. There are no advertising or tracking cookies.</p>
      <h2>Sharing</h2>
      <p>We do not sell or share your information. Google processes data as our service provider for sign-in, and Groq for AI reading.</p>
      <h2>Your choices</h2>
      <p>Sign out at any time from the account menu. You can remove Visual Data&apos;s access in your Google Account under Security, Third-party connections.</p>
      <h2>Contact</h2>
      <p>Questions: hemu1780@gmail.com</p>
    </LegalPage>
  );
}
