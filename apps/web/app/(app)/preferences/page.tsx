import { BillingSection } from '../../../components/billing-section.tsx';
import { DeleteAccount } from '../../../components/delete-account.tsx';
import { PreferencesForm } from '../../../components/preferences-form.tsx';

export const metadata = { title: 'Preferences' };

export default function Page() {
  return (
    <>
      <PreferencesForm />
      <BillingSection />
      <DeleteAccount />
    </>
  );
}
