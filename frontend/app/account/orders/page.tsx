'use client';

import { redirect } from 'next/navigation';

/** Orders live in the account area. */
export default function AccountOrdersPage() {
  redirect('/account?tab=orders');
}
