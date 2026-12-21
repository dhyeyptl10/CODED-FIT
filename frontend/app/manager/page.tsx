import Dashboard from '@/components/staff/Dashboard';

export const metadata = { title: 'Manager dashboard | Coded Fit', robots: { index: false, follow: false } };

export default function Page() {
  return <Dashboard role="manager" />;
}
