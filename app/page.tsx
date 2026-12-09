import Link from 'next/link';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { Empty, Loading, StatusCounts } from './ui';
import { get_lists, type ListSummary } from '@/lib/data';
import { TAGLINE } from '@/lib/product';
import { require_user } from '@/lib/session';

export default function Home() {
    return (
        <main>
            <div className="page-head">
                <div>
                    <h1>Your lists</h1>
                    <p className="muted">{TAGLINE}</p>
                </div>
            </div>
            <Suspense fallback={<Loading label="Loading your lists…" kind="cards" />}>
                <YourLists />
            </Suspense>
        </main>
    );
}

async function YourLists() {
    await connection(); // read the lists at request time, never during the build
    const user = await require_user();
    const lists = await get_lists(user.id);
    // The demo is read only: no new lists
    const demo = !!user.demo;
    return (
        <section aria-labelledby="lists-heading">
            <div className="section-head">
                <h2 id="lists-heading">
                    Lists<span className="count">{lists.length}</span>
                </h2>
                {/* With no lists, the empty state has the button instead */}
                {!demo && lists.length > 0 && (
                    <Link href="/lists/new" className="btn btn-primary btn-small">
                        New list
                    </Link>
                )}
            </div>
            <Lists lists={lists} demo={demo} />
        </section>
    );
}

function Lists({ lists, demo }: { lists: ListSummary[]; demo: boolean }) {
    if (!lists.length) {
        if (demo) return <Empty title="No sample lists yet">The demo hasn&apos;t been set up.</Empty>;
        return (
            <Empty title="No lists yet">
                Make your first one: give it a name and what to find out, then add the items.
                <Link href="/lists/new" className="btn btn-primary empty-action">
                    New list
                </Link>
            </Empty>
        );
    }
    return (
        <ul className="list-cards">
            {lists.map(list => (
                <li key={list.id}>
                    <article className="card list-card">
                        <h3>
                            <Link href={`/lists/${encodeURIComponent(list.id)}`}>{list.name}</Link>
                        </h3>
                        {list.brief && <p className="brief">{list.brief}</p>}
                        <div className="list-card-foot">
                            <span className="faint small">
                                {list.total} item{list.total === 1 ? '' : 's'}
                            </span>
                            <StatusCounts counts={list.counts} total={list.total} />
                        </div>
                    </article>
                </li>
            ))}
        </ul>
    );
}
