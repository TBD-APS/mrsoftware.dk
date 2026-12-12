import React from 'react';
import { catalogue, dateAt, formatDate, type Lot, type Snapshot } from './fixture';

// The public view uses the pilot's stock summary, batch table, expiry queue and
// reorder cards. Authentication, writes and API hooks belong to the private app.
function BatchStatus({ lot, reminders }: { lot: Lot; reminders: number[] }) {
  if (lot.days < 0) return <span className="state-pill late">Udløbet</span>;
  if (lot.days === 0) return <span className="state-pill soon">Udløber i dag</span>;
  if (reminders.some(days => lot.days <= days)) return <span className="state-pill soon">Gennemgå snart</span>;
  return <span className="state-pill">Afventer gennemgang</span>;
}

export function InventoryExample({ model, received, hidden }: { model: Snapshot; received: boolean; hidden: boolean }) {
  const { lots, warehouse, recommendations, due, targetDays, historyDays } = model;
  const drafts = recommendations.filter(row => row.quantity > 0).length;
  const view = `${warehouse.id}-${received ? 'receipt' : 'baseline'}`;
  return <div className="inventory-view" data-example={view} hidden={hidden}>
    <div className="stock-summary">
      <div className="summary-tile"><span>Partier på lager</span><strong>{lots.length}</strong></div>
      <div className="summary-tile"><span>Til gennemgang</span><strong>{due}</strong></div>
      <div className="summary-tile"><span>Genbestillingsforslag</span><strong>{drafts}</strong></div>
    </div>
    <section className="inventory-panel" aria-labelledby={view + '-stock'}>
      <div className="panel-heading"><h2 id={view + '-stock'}>Beholdning pr. parti</h2><span>{warehouse.name}</span></div>
      <table className="stock-table">
        <thead><tr><th scope="col">Vare</th><th scope="col">Parti</th><th scope="col">På lager</th><th scope="col">Udløb</th><th scope="col">Status</th></tr></thead>
        <tbody>{lots.map(lot => {
          const item = catalogue[lot.sku];
          const expiry = dateAt(lot.days);
          return <tr key={lot.code} data-batch={lot.code}>
            <th scope="row">{item.name}<small>{lot.sku}</small></th>
            <td className="lot-code">{lot.code}</td>
            <td>{lot.quantity} {item.unit}</td>
            <td><time dateTime={expiry}>{formatDate(expiry)}</time></td>
            <td><BatchStatus lot={lot} reminders={warehouse.reminders} /></td>
          </tr>;
        })}</tbody>
      </table>
    </section>
    <div className="details-grid">
      <section className="inventory-panel" aria-labelledby={view + '-expiry'}>
        <div className="panel-heading"><h2 id={view + '-expiry'}>Udløbsgennemgang</h2></div>
        <p className="section-note">Tidligste udløb først. Eksemplet bruger {warehouse.reminders.join(' og ')} dage som påmindelse om gennemgang.</p>
        <ol className="review-list">{lots.map(lot => <li key={lot.code} data-review-batch={lot.code}>
          <div><strong>{catalogue[lot.sku].name}</strong><small>{lot.code}</small></div>
          <span className={lot.days < 0 ? 'late-text' : ''}>{lot.days < 0
            ? `${Math.abs(lot.days)} dage over udløb` : lot.days === 0 ? 'Udløber i dag' : `Om ${lot.days} dage`}</span>
        </li>)}</ol>
      </section>
      <section className="inventory-panel" aria-labelledby={view + '-reorder'}>
        <div className="panel-heading"><h2 id={view + '-reorder'}>Genbestillingsforslag</h2></div>
        <p className="section-note">Et forslag til gennemgang beregnet ud fra fiktive køb og lager, der holder ud over perioden.</p>
        <div className="reorder-list">{recommendations.map(({ sku, item, history, purchased, target, eligible, quantity }) =>
          <article className="order-card" data-sku={sku} key={sku}>
            <header><h3>{item.name}</h3>{history.length > 0 && <strong data-suggested>{quantity} {item.unit}</strong>}</header>
            {history.length ? <><dl className="reorder-metrics">
              <div><dt>Køb på {historyDays} dage</dt><dd>{purchased} {item.unit}</dd></div>
              <div><dt>Mål for {targetDays} dage</dt><dd>{target} {item.unit}</dd></div>
              <div><dt>Lager efter perioden</dt><dd>{eligible} {item.unit}</dd></div>
            </dl>
            <details><summary>Køb og beregning</summary>
              <p>{purchased} × {targetDays} ÷ {historyDays}, rundet op, minus {eligible} på lager. Mindst nul.</p>
              <ul>{history.map(row => <li key={row.days}><time dateTime={dateAt(row.days)}>{formatDate(dateAt(row.days))}</time> · {row.quantity} {item.unit}</li>)}</ul>
            </details></> : <p className="muted">Ingen køb i eksempelperioden.</p>}
          </article>
        )}</div>
      </section>
    </div>
  </div>;
}
