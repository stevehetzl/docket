import Link from 'next/link';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';
import {
    AddItems,
    AddItemsForm,
    Brief,
    EditList,
    FindItemsForm,
    InvokeDBPanel,
    ResearchButton,
    RetryFailedButton,
    RetryItemButton,
    RunnerSwitch,
    Suggestions,
    WebhookPanel
} from '../../forms';
import { AutoRefresh } from '../../auto-refresh';
import { Empty, Loading, StatusCounts, StatusPill } from '../../ui';
import {
    get_items,
    get_latest_discovery,
    get_list,
    type Discovery,
    type Item,
    type List
} from '@/lib/data';
import { is_busy, is_running } from '@/lib/discovery-session';
import { field_lines } from '@/lib/fields';
import { invokedb_webhook_url, mapping_lines } from '@/lib/invokedb-source';
import { count_by_status } from '@/lib/lists';
import { budget_usd, console_session_url, session_budget } from '@/lib/research-session';
import { can_use_managed } from '@/lib/runner';
import { require_user } from '@/lib/session';
import { curl_example, request_origin, webhook_url } from '@/lib/webhook';

export default function ListPage({ params }: PageProps<'/lists/[id]'>) {
    return (
        <main>
            <Link href="/" className="crumb">
                ← Lists
            </Link>
            <Suspense fallback={<Loading label="Loading the list…" kind="rows" />}>
                <ListView params={params} />
            </Suspense>
        </main>
    );
}

async function ListView({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    await connection();
    const user = await require_user();
    // Another user's list is a 404, the same as one that doesn't exist
    const list = await get_list(id, user.id);
    if (!list) notFound();
    const [items, discovery] = await Promise.all([get_items(list), get_latest_discovery(list)]);
    const waiting = items.filter(item => item.status === 'new').length;
    const failed = items.filter(item => item.status === 'failed').length;
    const origin = request_origin(await headers());
    // The demo is read only: none of the controls that write or start research or a search, and
    // no refreshing (its `researching` items are sample data that never finish)
    const demo = !!user.demo;
    const can_manage = can_use_managed(user.login, process.env.DOCKET_MANAGED_LOGINS);
    return (
        <>
            <AutoRefresh active={!demo && is_busy(items, discovery)} />
            <EditList
                list_id={list.id}
                name={list.name}
                brief={list.brief}
                fields={field_lines(list.fields)}
                read_only={demo}
            >
                <h1>{list.name}</h1>
                {items.length > 0 && <StatusCounts counts={count_by_status(items)} total={items.length} />}
                <Brief text={list.brief} />
                {list.fields.length > 0 && (
                    <details className="fields">
                        <summary>
                            What it finds out about each item: {list.fields.map(f => f.name).join(', ')}
                        </summary>
                        <ul className="chips">
                            {list.fields.map(f => (
                                <li key={f.name} className="chip" title={f.description || undefined}>
                                    <strong>{f.name}</strong>
                                    <span className="faint">{f.type}</span>
                                    {f.description && <span className="muted">{f.description}</span>}
                                </li>
                            ))}
                        </ul>
                    </details>
                )}
            </EditList>

            {!demo && (
                <section className="section card add-panel" aria-labelledby="add-heading">
                    <h2 id="add-heading">Add items</h2>
                    <AddItems
                        type={
                            <AddItemsForm
                                list_id={list.id}
                                note={
                                    list.runner === 'local'
                                        ? 'New items wait for your runner.'
                                        : 'New items wait until you click Research.'
                                }
                            />
                        }
                        // Finding items runs on the app's key, so only for the logins in DOCKET_MANAGED_LOGINS
                        find={can_manage ? <FindItems list_id={list.id} discovery={discovery} /> : null}
                        start={to_review(discovery) > 0 || is_running(discovery) ? 'find' : 'type'}
                        waiting={to_review(discovery)}
                    />
                </section>
            )}

            <section className="section" aria-labelledby="items-heading">
                <div className="section-head">
                    <h2 id="items-heading">
                        Items<span className="count">{items.length}</span>
                    </h2>
                </div>
                {list.runner === 'local' ? (
                    !demo && (
                        <p className="muted small">
                            Researched by your own runner: new items are queued until it claims them.{' '}
                            <Link href="/settings">Runner tokens</Link>
                        </p>
                    )
                ) : !demo && !can_manage ? (
                    // A list made before runners existed reads as managed, but the app's key
                    // researches only the lists of the logins in DOCKET_MANAGED_LOGINS
                    <p className="callout callout-info" role="status">
                        This list can&apos;t be researched with the app&apos;s key (only the owner&apos;s
                        lists can). Switch it to your own runner to research its items.
                    </p>
                ) : (
                    !demo && waiting > 0 && <ResearchButton list_id={list.id} waiting={waiting} />
                )}
                {!demo && failed > 0 && <RetryFailedButton list_id={list.id} failed={failed} />}
                {items.length === 0 ? (
                    <Empty title="No items yet">
                        {demo
                            ? 'This list has no items.'
                            : 'Type some in above, find them with AI, or connect a source under Settings and connections.'}
                    </Empty>
                ) : (
                    <ItemRows items={items} demo={demo} />
                )}
            </section>

            {!demo && <Settings list={list} origin={origin} can_manage={can_manage} />}
        </>
    );
}

/** How many suggestions of the list's last search wait for review. */
function to_review(discovery: Discovery | null): number {
    return discovery?.status === 'done' ? discovery.suggestions.length : 0;
}

/**
 * What's set up once per list, closed by default: who researches it, its webhook URL and a watched
 * InvokeDB table. The summary says how each is set, so it rarely needs opening.
 */
function Settings({ list, origin, can_manage }: { list: List; origin: string; can_manage: boolean }) {
    const state = [
        list.runner === 'local' ? 'Researched by your runner' : 'Researched by Docket',
        list.webhook_token ? 'webhook URL on' : 'no webhook URL',
        list.source ? `watching the InvokeDB table "${list.source.table}"` : 'no InvokeDB table'
    ].join(' · ');
    return (
        <details className="section card settings">
            <summary>
                <span className="settings-title">Settings and connections</span>
                <span className="muted small">{state}</span>
            </summary>
            <div className="settings-body">
                <section aria-labelledby="runner-heading">
                    <h3 id="runner-heading">Who researches this list</h3>
                    <p className="card-sub">
                        {list.runner === 'local' ? (
                            <>
                                Your own runner, on your machine and your key.{' '}
                                <Link href="/settings">Runner tokens</Link>
                            </>
                        ) : (
                            "Docket, on the app's key."
                        )}
                    </p>
                    <RunnerSwitch list_id={list.id} runner={list.runner} can_manage={can_manage} />
                </section>
                <section aria-labelledby="webhook-heading">
                    <h3 id="webhook-heading">Add items from anywhere</h3>
                    <p className="card-sub">A secret URL that adds items to this list.</p>
                    <WebhookPanel
                        list_id={list.id}
                        url={list.webhook_token ? webhook_url(origin, list.id, list.webhook_token) : null}
                        curl={list.webhook_token ? curl_example(origin, list.id, list.webhook_token) : null}
                    />
                </section>
                <section aria-labelledby="invokedb-heading">
                    <h3 id="invokedb-heading">Watch an InvokeDB table</h3>
                    <p className="card-sub">
                        {list.source
                            ? `Watching "${list.source.table}": new rows become items here.`
                            : 'Rows added to a table in your InvokeDB account become items here.'}
                    </p>
                    {/* Only whether a key and a secret are stored: they never reach the browser */}
                    <InvokeDBPanel
                        list_id={list.id}
                        url={invokedb_webhook_url(origin, list.id)}
                        table={list.source?.table ?? ''}
                        input_columns={list.source?.input_columns.join(', ') ?? ''}
                        answer_columns={mapping_lines(list.source?.answer_columns ?? {})}
                        has_key={!!list.source?.key}
                        has_secret={!!list.source?.secret}
                        field_names={list.fields.map(f => f.name)}
                    />
                </section>
            </div>
        </details>
    );
}

/** The list's last search (running, failed, or its suggestions waiting) and the Find items form. */
function FindItems({ list_id, discovery }: { list_id: string; discovery: Discovery | null }) {
    const running = is_running(discovery);
    return (
        <div className="form">
            {discovery && running && (
                <p className="callout callout-info" role="status">
                    Looking for up to {discovery.count}: “{discovery.request}”. The suggestions appear
                    here on their own when the search ends, usually within a few minutes.
                </p>
            )}
            {discovery?.status === 'failed' && (
                <p className="callout callout-danger">
                    The search for “{discovery.request}” failed: {discovery.error || 'no reason given.'}
                    {discovery.session_id && (
                        <>
                            {' '}
                            <a href={console_session_url(discovery.session_id)} rel="noopener noreferrer">
                                The session in the Console
                            </a>
                        </>
                    )}
                </p>
            )}
            {discovery?.status === 'done' &&
                (discovery.suggestions.length ? (
                    <>
                        <h3 className="find-head">
                            {discovery.suggestions.length} suggestions for “{discovery.request}”: pick the ones
                            to research
                        </h3>
                        <Suggestions
                            key={discovery.id}
                            list_id={list_id}
                            discovery_id={discovery.id}
                            suggestions={discovery.suggestions}
                            item_budget_usd={item_budget_usd()}
                        />
                    </>
                ) : (
                    <p className="callout callout-info">
                        The search for “{discovery.request}” found nothing that isn&apos;t on the list
                        already.
                    </p>
                ))}
            {to_review(discovery) > 0 && <h3 className="find-head find-again">Search again</h3>}
            <FindItemsForm
                list_id={list_id}
                request={discovery?.request ?? ''}
                count={discovery?.count ? String(discovery.count) : ''}
                again={!!discovery}
                running={running}
            />
        </div>
    );
}

/** One item's research budget in dollars, or null if DOCKET_ITEM_BUDGET_USD isn't a valid amount. */
function item_budget_usd(): number | null {
    try {
        return budget_usd(session_budget(process.env.DOCKET_ITEM_BUDGET_USD));
    } catch {
        return null;
    }
}

function ItemRows({ items, demo }: { items: Item[]; demo: boolean }) {
    return (
        <ul className="rows">
            <li className="row rows-head" aria-hidden="true">
                <span>Item</span>
                <span>Status</span>
                <span>Summary</span>
            </li>
            {items.map(item => (
                <li key={item.id} className="row">
                    <Link href={`/items/${encodeURIComponent(item.id)}`} className="row-title">
                        {item.input}
                    </Link>
                    <span>
                        <StatusPill status={item.status} />
                        {item.status === 'failed' && !demo && <RetryItemButton item_id={item.id} />}
                    </span>
                    {item.status === 'failed' ? (
                        <span className="row-summary is-error">
                            {item.error || 'The research failed.'}
                            {item.session_id && (
                                <>
                                    {' '}
                                    <a href={console_session_url(item.session_id)} rel="noopener noreferrer">
                                        The session in the Console
                                    </a>
                                </>
                            )}
                        </span>
                    ) : (
                        <span className="row-summary">
                            {item.summary ||
                                (item.status === 'researching'
                                    ? 'Being researched…'
                                    : item.status === 'queued'
                                      ? 'Waiting for your runner.'
                                      : 'Not researched yet.')}
                        </span>
                    )}
                </li>
            ))}
        </ul>
    );
}
