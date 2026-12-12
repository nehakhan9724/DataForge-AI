import LegalPage from '@/components/LegalPage';

export const metadata = { title: 'Terms — Visual Data' };

export default function Terms() {
  return (
    <LegalPage title="Terms of use" updated="25 November 2026">
      <p>By using Visual Data you agree to these terms.</p>
      <h2>The service</h2>
      <p>Visual Data reads files and text you provide and returns structured data using AI. Results can contain mistakes. Check important values against the original before you rely on them.</p>
      <h2>Fair use</h2>
      <ul>
        <li>Each account can run up to 30 extractions per hour.</li>
        <li>Files up to 30 MB are supported.</li>
        <li>Do not upload content you do not have the right to process, or use the service to break the law.</li>
      </ul>
      <h2>Availability</h2>
      <p>The service is provided as is, without guarantees of availability or accuracy, and may change or stop at any time.</p>
      <h2>Contact</h2>
      <p>Questions: hemu1780@gmail.com</p>
    </LegalPage>
  );
}
