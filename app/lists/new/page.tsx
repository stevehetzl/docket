import Link from 'next/link';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { NewListForm } from '../../forms';
import { Empty, Loading } from '../../ui';
import { can_use_managed } from '@/lib/runner';
import { require_user } from '@/lib/session';

export default function NewListPage() {
    return (
        <main>
            <Link href="/" className="crumb">
                ← Lists
            </Link>
            <div className="page-head">
                <div>
                    <h1>New list</h1>
                    <p className="muted">
                        Name it and say what to find out about each item. Optionally, describe what to
                        look for and an agent suggests the items.
                    </p>
                </div>
            </div>
            <Suspense fallback={<Loading label="Loading…" kind="rows" />}>
                <NewList />
            </Suspense>
        </main>
    );
}

async function NewList() {
    await connection(); // who is signed in is known at request time, never during the build
    const user = await require_user();
    // The demo is read only: no form (create_list_action refuses the demo too)
    if (user.demo) {
        return (
            <Empty title="The demo is read only">
                <span>
                    Sign in with your own account to make lists. <Link href="/">Back to the lists</Link>
                </span>
            </Empty>
        );
    }
    return (
        <section className="card">
            <NewListForm can_manage={can_use_managed(user.login, process.env.DOCKET_MANAGED_LOGINS)} />
            <p className="form-cancel small">
                <Link href="/">Cancel</Link>
            </p>
        </section>
    );
}
