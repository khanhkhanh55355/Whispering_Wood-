"use client";
import { emitToast } from "@/lib/toast";
import { OrderTable } from "@/components/admin/OrderTable";
import { ErpState, Pager } from "@/components/admin/ErpUi";
import { BoneSkeleton } from "@/components/ui/BoneSkeleton";
import { ErpTableFixture } from "@/components/ui/SkeletonFixtures";
import { OrderActions } from "./orders/OrderActionsPanel";
import { useOrdersPage } from "./orders/useOrdersPage";
import { OrderFiltersBar } from "./orders/OrderFiltersBar";
export function OrdersPage() {
  const {
    copy,
    label,
    status,
    q,
    overdueEta,
    from,
    to,
    selected,
    setSelected,
    busyOrderId,
    highlightedOrderId,
    selectedIds,
    setSelectedIds,
    exporting,
    flashRow,
    quickForm,
    admin,
    resource,
    rows,
    updateParams,
    toggleSelect,
    toggleSelectAll,
    handleBulkConfirm,
    handleExportCsv,
    savedViews,
    handleQuickAction,
  } = useOrdersPage();
  return (
    <>
      <OrderFiltersBar
        copy={copy}
        label={label}
        status={status}
        q={q}
        overdueEta={overdueEta}
        from={from}
        to={to}
        selectedIds={selectedIds}
        setSelectedIds={setSelectedIds}
        exporting={exporting}
        quickForm={quickForm}
        admin={admin}
        resource={resource}
        updateParams={updateParams}
        handleBulkConfirm={handleBulkConfirm}
        handleExportCsv={handleExportCsv}
        savedViews={savedViews}
      />
      <ErpState error={quickForm.error} />
      <ErpState error={resource.error} retry={resource.retry} />
      <div className="ww-soft-refresh" data-fetching={resource.fetching ? "true" : undefined}>
        {resource.fetching && <span className="ww-refresh-bar" aria-hidden="true" />}
        <div className="ww-soft-refresh-body">
          <BoneSkeleton
            name="erp-orders-table"
            surface="erp"
            loading={resource.loading}
            fixture={<ErpTableFixture cols={6} rows={6} />}
          >
            {resource.data && (
              <>
                <OrderTable
                  orders={rows}
                  admin={admin}
                  busyOrderId={busyOrderId}
                  highlightedOrderId={highlightedOrderId}
                  selectedIds={selectedIds}
                  onToggleSelect={!admin ? toggleSelect : undefined}
                  onToggleSelectAll={!admin ? toggleSelectAll : undefined}
                  onSelect={(order) => setSelected({ order })}
                  onQuickAction={handleQuickAction}
                />
                <Pager
                  page={resource.page}
                  total={resource.data.meta?.total ?? 0}
                  onPage={resource.setPage}
                />
              </>
            )}
          </BoneSkeleton>
        </div>
      </div>
      {selected && (
        <OrderActions
          key={`${selected.order.id}:${selected.initialAction ?? ""}`}
          order={selected.order}
          admin={admin}
          initialAction={selected.initialAction}
          close={() => setSelected(null)}
          saved={() => {
            const savedOrder = selected.order;
            resource.retry();
            setSelected(null);
            flashRow(savedOrder.id);
            emitToast({
              message: `${copy("erpToastOrderUpdated")} (${savedOrder.orderCode})`,
              tone: "celestial",
            });
          }}
        />
      )}
    </>
  );
}
