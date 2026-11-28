import React, { useMemo, useState, useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Compass,
  Cpu,
  History,
  Navigation,
  PackageCheck,
  RefreshCw,
  Send,
  ShieldCheck,
  Sliders,
  Truck,
  Zap,
} from 'lucide-react';
import {
  AllocationRecord,
  ReliefCentreRecord,
  ResourceRecord,
  VillageRecord,
  ResourceOptimizationResponseDto,
  OptimizationAllocationRecommendation,
} from '../types/disaster.ts';
import {
  changeAllocationStatus,
  dispatchResourceAllocation,
  optimizeResourcesWithOrTools,
} from '../services/apiClient.ts';
import {
  buildOrToolsOptimizationPayload,
  computeVillageAllocationProfiles,
  detectResourceShortages,
  generateRuleBasedRecommendations,
  RESOURCE_CATEGORY_META,
  ResourceCategoryKey,
  RuleEngineRecommendationItem,
  validateAllocationConstraints,
} from '../services/resourceAllocationService.ts';

interface ResourceAllocationPageProps {
  resources: ResourceRecord[];
  allocations: AllocationRecord[];
  villages: VillageRecord[];
  reliefCentres?: ReliefCentreRecord[];
  token: string | null;
  onAllocationSaved: () => void;
}

export const ResourceAllocationPage: React.FC<ResourceAllocationPageProps> = ({
  resources,
  allocations,
  villages,
  reliefCentres = [],
  token,
  onAllocationSaved,
}) => {
  // Compute village prioritization, population requirements, and relief centre distances
  const villageProfiles = useMemo(
    () =>
      computeVillageAllocationProfiles(
        villages,
        resources,
        reliefCentres,
        allocations
      ),
    [villages, resources, reliefCentres, allocations]
  );

  // Compute rule-based recommendations
  const ruleRecommendations = useMemo(
    () => generateRuleBasedRecommendations(villageProfiles, resources),
    [villageProfiles, resources]
  );

  // Detect resource shortages across all 6 categories
  const shortageReport = useMemo(
    () => detectResourceShortages(villageProfiles, resources),
    [villageProfiles, resources]
  );

  // Prepare Google OR-Tools optimization contract payload
  const orToolsPayload = useMemo(
    () => buildOrToolsOptimizationPayload(villageProfiles, resources),
    [villageProfiles, resources]
  );

  // UI state
  const [showOrToolsModal, setShowOrToolsModal] = useState<boolean>(false);
  const [activeOptimizerTab, setActiveOptimizerTab] = useState<'OR_TOOLS' | 'RULE_BASED'>('OR_TOOLS');
  const [orToolsResult, setOrToolsResult] = useState<ResourceOptimizationResponseDto | null>(null);
  const [isOptimizing, setIsOptimizing] = useState<boolean>(false);
  const [selectedResourceId, setSelectedResourceId] = useState<string>(
    resources[0]?.id || 'RES-BOAT-05'
  );
  const [selectedVillageId, setSelectedVillageId] = useState<string>(
    villageProfiles[0]?.village.id || villages[0]?.id || 'VIL-MAJ-01'
  );
  const [quantity, setQuantity] = useState<number>(6);
  const [dispatchMode, setDispatchMode] = useState<'DISPATCHED' | 'RECOMMENDED'>(
    'DISPATCHED'
  );
  const [rationale, setRationale] = useState<string>(
    'Rule Engine Dispatch: Allocated based on village priority score, vulnerable population demand, and distance from nearest relief centre.'
  );
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'SUCCESS' | 'ERROR';
    message: string;
  } | null>(null);

  // History filters
  const [historyStatusFilter, setHistoryStatusFilter] = useState<string>('ALL');
  const [historyCategoryFilter, setHistoryCategoryFilter] =
    useState<string>('ALL');

  const selectedResource = useMemo(
    () =>
      resources.find((r) => r.id === selectedResourceId) || resources[0],
    [resources, selectedResourceId]
  );

  const selectedProfile = useMemo(
    () =>
      villageProfiles.find((p) => p.village.id === selectedVillageId) ||
      villageProfiles[0],
    [villageProfiles, selectedVillageId]
  );

  // Real-time constraint validation for the currently selected resource, village, and quantity
  const constraintCheck = useMemo(() => {
    if (!selectedResource || !selectedProfile) return null;
    return validateAllocationConstraints(
      selectedResource,
      selectedProfile,
      quantity
    );
  }, [selectedResource, selectedProfile, quantity]);

  // Summary metrics
  const kpiMetrics = useMemo(() => {
    const shortageItemsCount = shortageReport.filter(
      (s) => s.severity !== 'SUFFICIENT'
    ).length;
    const criticalShortageCount = shortageReport.filter(
      (s) => s.severity === 'CRITICAL_SHORTAGE'
    ).length;
    const pendingRecommendedCount =
      allocations.filter((a) => a.status === 'RECOMMENDED').length +
      ruleRecommendations.length;
    const dispatchedCount = allocations.filter(
      (a) => a.status === 'DISPATCHED' || a.status === 'DELIVERED'
    ).length;

    return {
      shortageItemsCount,
      criticalShortageCount,
      pendingRecommendedCount,
      dispatchedCount,
    };
  }, [shortageReport, allocations, ruleRecommendations]);

  const filteredHistory = useMemo(() => {
    return allocations.filter((alc) => {
      if (historyStatusFilter !== 'ALL' && alc.status !== historyStatusFilter) {
        return false;
      }
      if (
        historyCategoryFilter !== 'ALL' &&
        alc.category !== historyCategoryFilter
      ) {
        return false;
      }
      return true;
    });
  }, [allocations, historyStatusFilter, historyCategoryFilter]);

  const handleLoadRecommendationIntoForm = (rec: RuleEngineRecommendationItem) => {
    setSelectedResourceId(rec.resourceId);
    setSelectedVillageId(rec.villageId);
    setQuantity(rec.recommendedQty);
    setRationale(rec.rationale);
    setDispatchMode('DISPATCHED');
  };

  const handleApproveRuleRecommendation = async (
    rec: RuleEngineRecommendationItem
  ) => {
    const resItem = resources.find((r) => r.id === rec.resourceId);
    const profItem = villageProfiles.find((p) => p.village.id === rec.villageId);
    if (!resItem || !profItem) return;

    const validation = validateAllocationConstraints(
      resItem,
      profItem,
      rec.recommendedQty
    );
    if (!validation.isValid) {
      setFeedbackBanner({
        type: 'ERROR',
        message:
          validation.violationMessage ||
          'Allocation exceeds available stock or shelter/transport capacity.',
      });
      return;
    }

    setBusyActionId(rec.id);
    setFeedbackBanner(null);
    try {
      await dispatchResourceAllocation(
        {
          resourceId: rec.resourceId,
          resourceName: rec.resourceName,
          category: rec.category,
          quantity: rec.recommendedQty,
          unit: rec.unit,
          targetVillage: rec.villageName,
          targetDistrict: rec.districtName,
          priorityScore: rec.priorityScore,
          rationale: rec.rationale,
          status: 'DISPATCHED',
        },
        token
      );
      setFeedbackBanner({
        type: 'SUCCESS',
        message: `Approved & dispatched ${rec.recommendedQty} ${rec.unit} of ${rec.resourceName} to ${rec.villageName} (${rec.districtName}).`,
      });
      onAllocationSaved();
    } catch (err: any) {
      setFeedbackBanner({
        type: 'ERROR',
        message: err.message || 'Failed to approve allocation.',
      });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleUpdateExistingAllocationStatus = async (
    alc: AllocationRecord,
    nextStatus: 'DISPATCHED' | 'DELIVERED'
  ) => {
    setBusyActionId(alc.id);
    setFeedbackBanner(null);
    try {
      await changeAllocationStatus(alc.id, nextStatus, token);
      setFeedbackBanner({
        type: 'SUCCESS',
        message: `Allocation ${alc.id} (${alc.quantity} ${alc.unit} to ${alc.targetVillage}) updated to ${nextStatus}.`,
      });
      onAllocationSaved();
    } catch (err: any) {
      setFeedbackBanner({
        type: 'ERROR',
        message: err.message || 'Could not update allocation status.',
      });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleRunOrToolsOptimization = async () => {
    setIsOptimizing(true);
    try {
      const res = await optimizeResourcesWithOrTools(
        { solverTimeoutSeconds: 8.0, solverBackend: 'SCIP' },
        token
      );
      setOrToolsResult(res);
      setFeedbackBanner({
        type: 'SUCCESS',
        message: `Google OR-Tools solver finished in ${res.solverExecutionTimeMs} ms (${res.status}). Generated ${res.allocations.length} mathematically optimal allocations.`,
      });
    } catch (err: any) {
      setFeedbackBanner({
        type: 'ERROR',
        message: err.message || 'OR-Tools optimization failed.',
      });
    } finally {
      setIsOptimizing(false);
    }
  };

  useEffect(() => {
    handleRunOrToolsOptimization();
  }, []);

  const handleApproveOrToolsAllocation = async (alloc: OptimizationAllocationRecommendation) => {
    const res = resources.find((r) => r.category === alloc.category);
    if (!res) return;

    setBusyActionId(alloc.id);
    setFeedbackBanner(null);
    try {
      await dispatchResourceAllocation(
        {
          resourceId: res.id,
          resourceName: alloc.resourceName,
          category: alloc.category,
          quantity: alloc.allocatedQuantity,
          unit: alloc.unit,
          targetVillage: alloc.villageName,
          targetDistrict: alloc.districtName,
          priorityScore: alloc.priorityScore,
          rationale: alloc.rationale,
          status: 'DISPATCHED',
        },
        token
      );
      setFeedbackBanner({
        type: 'SUCCESS',
        message: `OR-Tools Plan Approved: Dispatched ${alloc.allocatedQuantity} ${alloc.unit} of ${alloc.resourceName} to ${alloc.villageName} (${alloc.districtName}).`,
      });
      onAllocationSaved();
    } catch (err: any) {
      setFeedbackBanner({
        type: 'ERROR',
        message: err.message || 'Failed to dispatch optimized allocation.',
      });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleLoadOrToolsAllocationIntoForm = (alloc: OptimizationAllocationRecommendation) => {
    const res = resources.find((r) => r.category === alloc.category);
    if (res) setSelectedResourceId(res.id);
    setSelectedVillageId(alloc.villageId);
    setQuantity(alloc.allocatedQuantity);
    setRationale(alloc.rationale);
    setDispatchMode('DISPATCHED');
  };

  const handleManualDispatchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedResource || !selectedProfile || !constraintCheck) return;

    if (!constraintCheck.isValid) {
      setFeedbackBanner({
        type: 'ERROR',
        message:
          constraintCheck.violationMessage ||
          'Cannot allocate more than available stock, shelter capacity, or transport capacity.',
      });
      return;
    }

    setBusyActionId('FORM_SUBMIT');
    setFeedbackBanner(null);
    try {
      await dispatchResourceAllocation(
        {
          resourceId: selectedResource.id,
          resourceName: selectedResource.name,
          category: selectedResource.category,
          quantity,
          unit: selectedResource.unit,
          targetVillage: selectedProfile.village.name,
          targetDistrict: selectedProfile.village.districtName,
          priorityScore: selectedProfile.priorityScore,
          rationale,
          status: dispatchMode,
        },
        token
      );
      setFeedbackBanner({
        type: 'SUCCESS',
        message: `${
          dispatchMode === 'DISPATCHED' ? 'Dispatched' : 'Queued recommendation for'
        } ${quantity.toLocaleString()} ${selectedResource.unit} of ${
          selectedResource.name
        } to ${selectedProfile.village.name}.`,
      });
      onAllocationSaved();
    } catch (err: any) {
      setFeedbackBanner({
        type: 'ERROR',
        message: err.message || 'Allocation failed constraint check.',
      });
    } finally {
      setBusyActionId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Module Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-xl font-bold text-slate-900 font-display flex items-center gap-2">
            <PackageCheck className="w-5 h-5 text-blue-600 shrink-0" />
            <span>
              Relief Resource Allocation, Village Prioritization &amp; Shortage
              Control
            </span>
          </h1>
          <p className="text-xs text-slate-500">
            Powered by Google OR-Tools Mixed-Integer Linear Programming (MILP) &amp; NDMA Priority Standards
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {orToolsResult && (
            <div className="hidden sm:flex items-center gap-2 text-xs mr-2">
              <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-mono text-[11px] font-semibold ${
                orToolsResult.isOptimal ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-blue-100 text-blue-800 border border-blue-300'
              }`}>
                <Cpu className="w-3.5 h-3.5" />
                <span>{orToolsResult.status} ({orToolsResult.solverExecutionTimeMs} ms)</span>
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-mono text-[11px] bg-slate-100 text-slate-700 border border-slate-200 font-semibold">
                <span>{orToolsResult.overallSatisfactionPct}% Satisfied</span>
              </span>
            </div>
          )}

          <button
            type="button"
            disabled={isOptimizing}
            onClick={handleRunOrToolsOptimization}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 rounded-lg shadow-sm transition-all cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isOptimizing ? 'animate-spin' : ''}`} />
            <span>{isOptimizing ? 'Solving with OR-Tools...' : 'Run Google OR-Tools MILP Solver'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowOrToolsModal(!showOrToolsModal)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5 text-slate-500" />
            <span>{showOrToolsModal ? 'Hide Model' : 'Mathematical Formulation'}</span>
          </button>
        </div>
      </div>

      {/* Google OR-Tools Architecture Inspector Modal / Drawer */}
      {showOrToolsModal && (
        <div className="bg-slate-900 text-slate-100 border border-slate-800 rounded-xl p-5 space-y-4 text-xs">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 pb-3 border-b border-slate-800">
            <div>
              <div className="text-[11px] font-mono uppercase tracking-wider text-blue-400">
                External Optimization Microservice Contract · Google OR-Tools (ortools.linear_solver)
              </div>
              <h2 className="text-sm font-bold text-white font-display mt-0.5">
                Mixed-Integer Linear Programming (MILP) Formulation &amp; Live Input Tensor
              </h2>
            </div>
            <span className="font-mono text-[11px] text-amber-300">
              Current Active Engine: RULE_BASED_DEMO · External OR-Tools Service: STANDBY
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2 bg-slate-950/70 p-3.5 rounded-lg border border-slate-800">
              <div className="font-semibold text-blue-300">
                Objective Function &amp; Hard Mathematical Constraints
              </div>
              <div className="font-mono text-[11px] text-emerald-300">
                {orToolsPayload.objectiveFunction}
              </div>
              <ul className="space-y-1 text-[11px] text-slate-300 font-mono pt-1">
                {orToolsPayload.hardConstraints.map((c, idx) => (
                  <li key={idx}>• {c}</li>
                ))}
              </ul>
            </div>

            <div className="space-y-1.5">
              <div className="font-semibold text-slate-300">
                Serialized JSON Payload for <code className="text-blue-300">POST /api/v1/optimize/or-tools</code>
              </div>
              <pre className="p-3 bg-slate-950 rounded-lg border border-slate-800 font-mono text-[10px] text-slate-300 max-h-48 overflow-y-auto">
                {JSON.stringify(orToolsPayload, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )}

      {feedbackBanner && (
        <div
          className={`rounded-xl px-4 py-3 border text-xs flex items-center justify-between gap-3 ${
            feedbackBanner.type === 'SUCCESS'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-red-50 border-red-200 text-red-950'
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            {feedbackBanner.type === 'SUCCESS' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
            )}
            <span>{feedbackBanner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="text-xs underline font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 1 & 2. Resource Inventory & Available Resource Quantities (All 6 Categories) */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 font-display">
              1. State Relief Resource Inventory &amp; Available Stock Quantities
            </h2>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {resources.map((res) => {
            const pctAvailable = Math.round(
              (res.availableStock / res.totalStock) * 100
            );
            const catMeta = RESOURCE_CATEGORY_META[res.category];
            const shortageInfo = shortageReport.find(
              (s) => s.resource.id === res.id
            );
            const isSelected = selectedResource?.id === res.id;

            return (
              <div
                key={res.id}
                onClick={() => setSelectedResourceId(res.id)}
                className={`bg-white border rounded-xl p-4 flex flex-col justify-between space-y-3 transition-all cursor-pointer ${
                  isSelected
                    ? 'border-blue-500 ring-1 ring-blue-500/30'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-blue-700">
                      {catMeta.shortLabel}
                    </span>
                    <span
                      className={`font-mono font-semibold text-[11px] ${
                        res.status === 'CRITICAL_SHORTAGE'
                          ? 'text-red-700'
                          : res.status === 'LOW_STOCK'
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {res.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 mt-1">
                    {res.name}
                  </h3>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Depot: {res.depotLocation}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between text-xs">
                    <span className="text-slate-600">Available / Total</span>
                    <span className="font-mono tabular-nums font-bold text-slate-900">
                      {res.availableStock.toLocaleString()} /{' '}
                      {res.totalStock.toLocaleString()} {res.unit} ({pctAvailable}
                      %)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${
                        res.status === 'CRITICAL_SHORTAGE'
                          ? 'bg-red-600'
                          : res.status === 'LOW_STOCK'
                          ? 'bg-amber-500'
                          : 'bg-blue-600'
                      }`}
                      style={{ width: `${Math.min(100, pctAvailable)}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-1 pt-1 text-[11px] text-slate-500 font-mono tabular-nums">
                    <div>Alloc: {res.allocatedStock.toLocaleString()}</div>
                    <div>Min Res: {res.minimumThreshold.toLocaleString()}</div>
                    <div className="text-right">
                      Need:{' '}
                      {shortageInfo?.totalDemandAcrossVillages.toLocaleString() ??
                        0}
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                  <span className="font-medium text-slate-700">
                    Requirement Rule:
                  </span>{' '}
                  {catMeta.ndmaStandardFormula}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 7. Automated Resource Shortage Detection Panel */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
          <div>
            <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>
                2. Automated Resource Shortage &amp; Reserve Threshold Detection
              </span>
            </h2>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
          {shortageReport.map((item) => (
            <div
              key={item.resource.id}
              className={`p-3.5 rounded-xl border space-y-2 ${
                item.severity === 'CRITICAL_SHORTAGE'
                  ? 'bg-red-50/50 border-red-200'
                  : item.severity === 'RESERVE_BREACH_WARNING'
                  ? 'bg-amber-50/50 border-amber-200'
                  : 'bg-slate-50/60 border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">
                  {item.categoryLabel}
                </span>
                <span
                  className={`font-mono font-bold text-[11px] ${
                    item.severity === 'CRITICAL_SHORTAGE'
                      ? 'text-red-700'
                      : item.severity === 'RESERVE_BREACH_WARNING'
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                  }`}
                >
                  {item.severity.replace(/_/g, ' ')}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 font-mono text-[11px] bg-white p-2 rounded-lg border border-slate-200/80">
                <div>
                  <div className="text-slate-400">Available</div>
                  <div className="font-bold text-slate-900">
                    {item.availableStock.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Pop Demand</div>
                  <div className="font-bold text-slate-900">
                    {item.totalDemandAcrossVillages.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Min Reserve</div>
                  <div className="font-bold text-slate-900">
                    {item.minimumThreshold.toLocaleString()}
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-slate-600 leading-relaxed">
                {item.actionRecommendation}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* 3, 4 & 5. Affected Village Prioritization, Population Requirements & Distance from Relief Centres */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
          <div>
            <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
              <Compass className="w-4 h-4 text-blue-600" />
              <span>
                3. Affected Village Prioritization, Population Requirements &amp;
                Relief Centre Proximity
              </span>
            </h2>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-2.5 px-3">Rank &amp; Priority</th>
                <th className="py-2.5 px-3">Affected Village &amp; Pop</th>
                <th className="py-2.5 px-3">Nearest Relief Centre &amp; Distance</th>
                <th className="py-2.5 px-3">Spare Shelter Cap</th>
                <th className="py-2.5 px-2 text-right">Rescue Teams</th>
                <th className="py-2.5 px-2 text-right">Food Kits</th>
                <th className="py-2.5 px-2 text-right">Water (kL)</th>
                <th className="py-2.5 px-2 text-right">Med Crates</th>
                <th className="py-2.5 px-2 text-right">Boats/Veh</th>
                <th className="py-2.5 px-2 text-right">Shelter Kits</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {villageProfiles.map((prof, idx) => {
                const isSelected =
                  selectedProfile?.village.id === prof.village.id;
                const reqs = prof.requirementsByCategory;

                return (
                  <tr
                    key={prof.village.id}
                    onClick={() => setSelectedVillageId(prof.village.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-3 px-3 font-mono whitespace-nowrap">
                      <div className="font-bold text-slate-900">
                        #{idx + 1} · {prof.priorityScore}/100
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {prof.village.evacuationStatus}
                      </div>
                    </td>

                    <td className="py-3 px-3">
                      <div className="font-semibold text-slate-900">
                        {prof.village.name}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {prof.village.districtName} · Pop:{' '}
                        {prof.village.population.toLocaleString()} (Vuln:{' '}
                        {prof.village.vulnerableCount.toLocaleString()})
                      </div>
                    </td>

                    <td className="py-3 px-3">
                      <div className="font-medium text-slate-800 flex items-center gap-1">
                        <Navigation className="w-3 h-3 text-blue-600 shrink-0" />
                        <span>{prof.nearestReliefCentre.centreName}</span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {prof.nearestReliefCentre.distanceKm} km · ~
                        {prof.nearestReliefCentre.estimatedTransitMins} mins
                        transit
                      </div>
                    </td>

                    <td className="py-3 px-3 font-mono whitespace-nowrap">
                      <div className="font-semibold text-slate-900">
                        {prof.nearestReliefCentre.spareShelterCapacityPersons.toLocaleString()}{' '}
                        beds
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Max{' '}
                        {prof.nearestReliefCentre.maxAdditionalShelterKitsSupported.toLocaleString()}{' '}
                        shelter kits
                      </div>
                    </td>

                    <td className="py-3 px-2 text-right font-mono tabular-nums">
                      {reqs.RESCUE_TEAMS.netUnmetRequirement}
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums">
                      {reqs.FOOD_RATIONS.netUnmetRequirement.toLocaleString()}
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums">
                      {reqs.DRINKING_WATER.netUnmetRequirement}
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums">
                      {reqs.MEDICINES.netUnmetRequirement}
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums">
                      {reqs.VEHICLES_BOATS.netUnmetRequirement}
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums">
                      {reqs.SHELTER_KITS.netUnmetRequirement.toLocaleString()}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 6 & 8. Rule-Based Recommendations & Constraint-Checked Allocation Approval Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Columns: Rule-Based Allocation Recommendations & Approval Queue */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <div>
              <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
                <Sliders className="w-4 h-4 text-blue-600" />
                <span>
                  4. Intelligent Allocation Recommendations &amp; Approval Queue
                </span>
              </h2>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {activeOptimizerTab === 'OR_TOOLS'
                  ? 'Mathematical optimization via Google OR-Tools (MILP/SCIP) with multi-variable constraints.'
                  : 'Transparent heuristic prioritization based on NDMA / Sphere standard baseline formulas.'}
              </div>
            </div>

            {/* Optimizer Engine Switcher */}
            <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200 text-xs shrink-0">
              <button
                type="button"
                onClick={() => setActiveOptimizerTab('OR_TOOLS')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition-all cursor-pointer ${
                  activeOptimizerTab === 'OR_TOOLS'
                    ? 'bg-white text-blue-700 shadow-xs border border-slate-200/60'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Cpu className="w-3.5 h-3.5 text-blue-600" />
                <span>Google OR-Tools MILP</span>
                {orToolsResult && (
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveOptimizerTab('RULE_BASED')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition-all cursor-pointer ${
                  activeOptimizerTab === 'RULE_BASED'
                    ? 'bg-white text-slate-900 shadow-xs border border-slate-200/60'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Sliders className="w-3.5 h-3.5 text-slate-500" />
                <span>Rule Heuristic (Fallback)</span>
              </button>
            </div>
          </div>

          {/* ACTIVE TAB: GOOGLE OR-TOOLS MILP OPTIMIZER */}
          {activeOptimizerTab === 'OR_TOOLS' && (
            <div className="space-y-3">
              {orToolsResult ? (
                <>
                  {/* Real-time Solver Telemetry Banner */}
                  <div className="p-3 rounded-lg bg-blue-50/70 border border-blue-200 text-slate-800 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold uppercase tracking-wider ${
                          orToolsResult.isOptimal ? 'bg-emerald-600 text-white' : 'bg-blue-600 text-white'
                        }`}>
                          {orToolsResult.status}
                        </span>
                        <strong className="text-slate-900 text-xs">
                          {orToolsResult.algorithm}
                        </strong>
                      </div>
                      <span className="font-mono text-[11px] text-slate-500">
                        Execution: {orToolsResult.solverExecutionTimeMs} ms · Objective: {orToolsResult.objectiveValue}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono text-[11px]">
                      <div className="bg-white/80 p-1.5 rounded border border-blue-100">
                        <span className="text-slate-400 block text-[10px]">TOTAL ALLOCATED</span>
                        <span className="font-bold text-blue-700">{orToolsResult.totalAllocatedUnits.toLocaleString()} units</span>
                      </div>
                      <div className="bg-white/80 p-1.5 rounded border border-blue-100">
                        <span className="text-slate-400 block text-[10px]">SATISFACTION</span>
                        <span className="font-bold text-emerald-700">{orToolsResult.overallSatisfactionPct}%</span>
                      </div>
                      <div className="bg-white/80 p-1.5 rounded border border-blue-100">
                        <span className="text-slate-400 block text-[10px]">UNMET SHORTAGE</span>
                        <span className="font-bold text-amber-700">{orToolsResult.totalShortageUnits.toLocaleString()} units</span>
                      </div>
                      <div className="bg-white/80 p-1.5 rounded border border-blue-100">
                        <span className="text-slate-400 block text-[10px]">ACTIVE TRIPS</span>
                        <span className="font-bold text-slate-800">{orToolsResult.allocations.length} consignments</span>
                      </div>
                    </div>
                  </div>

                  {/* Explicit Shortage Alerts from OR-Tools Slack Variables */}
                  {orToolsResult.shortageAlerts.length > 0 && (
                    <div className="space-y-1.5">
                      {orToolsResult.shortageAlerts.map((sh, idx) => (
                        <div key={idx} className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-start gap-2">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                          <div>
                            <span className="font-bold mr-1">
                              {sh.category} Shortage ({sh.deficitQuantity.toLocaleString()} units):
                            </span>
                            <span>{sh.recommendation}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Optimal Allocation Recommendations List */}
                  <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1">
                    {orToolsResult.allocations.map((alloc) => (
                      <div
                        key={alloc.id}
                        className="p-3.5 rounded-xl border border-blue-100 hover:border-blue-300 bg-white shadow-xs space-y-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded font-mono text-[10px] font-bold bg-blue-100 text-blue-800">
                              Priority {alloc.priorityScore}/100
                            </span>
                            <span>·</span>
                            <strong className="text-slate-900">
                              {alloc.villageName} ({alloc.districtName})
                            </strong>
                          </div>
                          <span className="font-mono text-[11px] text-slate-500">
                            {alloc.distanceKm} km from {alloc.centreName} (~{alloc.estimatedTransitMins} mins)
                          </span>
                        </div>

                        <div className="flex flex-wrap items-baseline justify-between gap-2 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                          <div>
                            <div className="text-[11px] text-slate-500">
                              Optimized Resource &amp; Consignment
                            </div>
                            <div className="font-bold text-slate-900 text-sm">
                              {alloc.resourceName}:{' '}
                              <span className="font-mono text-blue-700">
                                {alloc.allocatedQuantity.toLocaleString()} {alloc.unit}
                              </span>
                            </div>
                          </div>
                          <div className="text-right font-mono text-[11px]">
                            <div className="text-slate-500">
                              Demand: {alloc.demandedQuantity.toLocaleString()} {alloc.unit}
                            </div>
                            <div className="text-emerald-700 font-semibold">
                              {alloc.limitingConstraint}
                            </div>
                          </div>
                        </div>

                        <p className="text-slate-600 text-[11px]">{alloc.rationale}</p>

                        <div className="flex flex-wrap items-center justify-end gap-2 pt-1 border-t border-slate-100">
                          <button
                            type="button"
                            onClick={() => handleLoadOrToolsAllocationIntoForm(alloc)}
                            className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
                          >
                            Customize in Form
                          </button>
                          <button
                            type="button"
                            disabled={busyActionId === alloc.id}
                            onClick={() => handleApproveOrToolsAllocation(alloc)}
                            className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 rounded-lg transition-colors cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>
                              {busyActionId === alloc.id ? 'Dispatching...' : 'Approve & Dispatch'}
                            </span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="p-8 text-center space-y-3 bg-slate-50 rounded-xl border border-slate-200">
                  <Cpu className="w-8 h-8 text-blue-600 mx-auto animate-pulse" />
                  <div className="font-bold text-slate-800 text-sm">
                    Google OR-Tools Mathematical Optimization Ready
                  </div>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Click below to solve multi-village Mixed-Integer Linear Programming across all supply depots, transport fleets, and shelter limits.
                  </p>
                  <button
                    type="button"
                    disabled={isOptimizing}
                    onClick={handleRunOrToolsOptimization}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isOptimizing ? 'animate-spin' : ''}`} />
                    <span>Run OR-Tools Optimization</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ACTIVE TAB: RULE-BASED HEURISTIC FALLBACK */}
          {activeOptimizerTab === 'RULE_BASED' && (
            <div className="space-y-3 max-h-[580px] overflow-y-auto pr-1">
              <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 text-xs">
                <strong>Heuristic Fallback Active:</strong> Greedy prioritization based on NDMA standard ratios. Uses running available stock deduction.
              </div>
              {ruleRecommendations.map((rec) => (
                <div
                  key={rec.id}
                  className="p-4 rounded-xl border border-slate-200 hover:border-slate-300 bg-slate-50/40 space-y-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-blue-700">
                        Priority {rec.priorityScore}/100
                      </span>
                      <span>·</span>
                      <strong className="text-slate-900">
                        {rec.villageName} ({rec.districtName})
                      </strong>
                    </div>
                    <span className="font-mono text-[11px] text-slate-500">
                      {rec.distanceKm} km from {rec.nearestCentreName}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-baseline justify-between gap-2 bg-white p-2.5 rounded-lg border border-slate-200">
                    <div>
                      <div className="text-[11px] text-slate-400">
                        Recommended Resource &amp; Tranche
                      </div>
                      <div className="font-bold text-slate-900 text-sm">
                        {rec.resourceName}:{' '}
                        <span className="font-mono text-blue-700">
                          {rec.recommendedQty.toLocaleString()} {rec.unit}
                        </span>
                      </div>
                    </div>
                    <div className="text-right font-mono text-[11px] text-slate-500">
                      <div>
                        Pop Need: {rec.populationRequiredQty.toLocaleString()}{' '}
                        {rec.unit}
                      </div>
                      <div className="text-emerald-700 font-semibold">
                        {rec.limitingFactorLabel}
                      </div>
                    </div>
                  </div>

                  <p className="text-slate-600">{rec.rationale}</p>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleLoadRecommendationIntoForm(rec)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
                    >
                      Customize Quantity
                    </button>
                    <button
                      type="button"
                      disabled={busyActionId === rec.id}
                      onClick={() => handleApproveRuleRecommendation(rec)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        {busyActionId === rec.id
                          ? 'Approving...'
                          : 'Approve & Dispatch'}
                      </span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right 5 Columns: Constraint-Validated Allocation Authorization Form */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="pb-3 border-b border-slate-200">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-600">
              Hard Capacity Guardrails Enabled
            </div>
            <h2 className="text-base font-bold text-slate-900 font-display mt-0.5">
              Authorize &amp; Validate Relief Resource Allocation
            </h2>
          </div>

          <form onSubmit={handleManualDispatchSubmit} className="space-y-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                1. Select Relief Resource Category
              </label>
              <select
                value={selectedResourceId}
                onChange={(e) => setSelectedResourceId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900"
              >
                {resources.map((r) => (
                  <option key={r.id} value={r.id}>
                    {RESOURCE_CATEGORY_META[r.category].shortLabel} — {r.name}{' '}
                    (Avail: {r.availableStock.toLocaleString()} {r.unit})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                2. Target Affected Village
              </label>
              <select
                value={selectedVillageId}
                onChange={(e) => setSelectedVillageId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900"
              >
                {villageProfiles.map((p) => (
                  <option key={p.village.id} value={p.village.id}>
                    {p.village.name}, {p.village.districtName} (Priority:{' '}
                    {p.priorityScore}/100 · {p.nearestReliefCentre.distanceKm}{' '}
                    km to camp)
                  </option>
                ))}
              </select>
            </div>

            {/* Live Capacity & Requirement Telemetry Card */}
            {selectedResource && selectedProfile && constraintCheck && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-blue-600" />
                    <span>Capacity &amp; Population Requirement Checks</span>
                  </span>
                  <span className="font-mono text-[11px] font-bold text-blue-700">
                    Max Allowed:{' '}
                    {constraintCheck.maxAllowedQuantity.toLocaleString()}{' '}
                    {selectedResource.unit}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
                  <div className="bg-white p-2 rounded-lg border border-slate-200">
                    <div className="text-slate-400">Available Stock</div>
                    <div className="font-bold text-slate-900">
                      {constraintCheck.stockCap.toLocaleString()}{' '}
                      {selectedResource.unit}
                    </div>
                  </div>
                  <div className="bg-white p-2 rounded-lg border border-slate-200">
                    <div className="text-slate-400">Transport Cap</div>
                    <div className="font-bold text-slate-900">
                      {constraintCheck.transportCap.toLocaleString()}{' '}
                      {selectedResource.unit}
                    </div>
                  </div>
                  <div className="bg-white p-2 rounded-lg border border-slate-200">
                    <div className="text-slate-400">Shelter Cap</div>
                    <div className="font-bold text-slate-900">
                      {selectedResource.category === 'SHELTER_KITS'
                        ? `${constraintCheck.shelterCap.toLocaleString()} Kits`
                        : 'N/A (Non-Shelter)'}
                    </div>
                  </div>
                </div>

                <div className="text-[11px] text-slate-600 flex items-center justify-between pt-1">
                  <span>
                    Village Population Requirement:{' '}
                    <strong className="font-mono text-slate-900">
                      {selectedProfile.requirementsByCategory[
                        selectedResource.category
                      ].netUnmetRequirement.toLocaleString()}{' '}
                      {selectedResource.unit}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setQuantity(
                        Math.min(
                          constraintCheck.maxAllowedQuantity,
                          Math.max(
                            1,
                            selectedProfile.requirementsByCategory[
                              selectedResource.category
                            ].recommendedFeasibleAllocation
                          )
                        )
                      )
                    }
                    className="text-blue-700 font-semibold underline cursor-pointer"
                  >
                    Set to Optimal Feasible (
                    {selectedProfile.requirementsByCategory[
                      selectedResource.category
                    ].recommendedFeasibleAllocation.toLocaleString()}
                    )
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  3. Allocation Quantity ({selectedResource?.unit})
                </label>
                <input
                  type="number"
                  min={1}
                  max={constraintCheck?.maxAllowedQuantity ?? 99999}
                  value={quantity}
                  onChange={(e) =>
                    setQuantity(Math.max(0, parseInt(e.target.value, 10) || 0))
                  }
                  className={`w-full px-3 py-2 border rounded-lg font-mono tabular-nums text-slate-900 ${
                    constraintCheck && !constraintCheck.isValid
                      ? 'border-red-500 bg-red-50/40'
                      : 'border-slate-300'
                  }`}
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  4. Approval Action Mode
                </label>
                <select
                  value={dispatchMode}
                  onChange={(e) =>
                    setDispatchMode(
                      e.target.value as 'DISPATCHED' | 'RECOMMENDED'
                    )
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900"
                >
                  <option value="DISPATCHED">
                    Approve &amp; Dispatch Immediately
                  </option>
                  <option value="RECOMMENDED">
                    Save as Recommended Proposal
                  </option>
                </select>
              </div>
            </div>

            {constraintCheck && !constraintCheck.isValid && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-900 text-[11px] flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">
                    Hard Capacity Constraint Triggered
                  </div>
                  <div>{constraintCheck.violationMessage}</div>
                  <button
                    type="button"
                    onClick={() =>
                      setQuantity(constraintCheck.maxAllowedQuantity)
                    }
                    className="mt-1 underline font-semibold text-red-800 cursor-pointer"
                  >
                    Cap Quantity to Maximum Allowed (
                    {constraintCheck.maxAllowedQuantity.toLocaleString()}{' '}
                    {selectedResource?.unit})
                  </button>
                </div>
              </div>
            )}

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                5. Rule Engine Rationale &amp; Dispatch Instructions
              </label>
              <textarea
                rows={2}
                value={rationale}
                onChange={(e) => setRationale(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-slate-900"
                required
              />
            </div>

            <button
              type="submit"
              disabled={
                busyActionId === 'FORM_SUBMIT' ||
                Boolean(constraintCheck && !constraintCheck.isValid)
              }
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-lg transition-colors cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {busyActionId === 'FORM_SUBMIT'
                  ? 'Recording Allocation...'
                  : dispatchMode === 'DISPATCHED'
                  ? 'Approve & Dispatch Validated Allocation'
                  : 'Save Validated Allocation Recommendation'}
              </span>
            </button>
          </form>
        </div>
      </div>

      {/* 9. Complete Allocation History & Approval Ledger */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div>
            <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
              <History className="w-4 h-4 text-blue-600" />
              <span>
                5. Allocation History, Approval Status &amp; Delivery Ledger
              </span>
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={historyStatusFilter}
              onChange={(e) => setHistoryStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="ALL">All Statuses ({allocations.length})</option>
              <option value="RECOMMENDED">RECOMMENDED (Pending Approval)</option>
              <option value="DISPATCHED">DISPATCHED (In Transit)</option>
              <option value="DELIVERED">DELIVERED (Completed)</option>
            </select>

            <select
              value={historyCategoryFilter}
              onChange={(e) => setHistoryCategoryFilter(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="ALL">All Resource Categories</option>
              {(Object.keys(RESOURCE_CATEGORY_META) as ResourceCategoryKey[]).map(
                (cat) => (
                  <option key={cat} value={cat}>
                    {RESOURCE_CATEGORY_META[cat].shortLabel}
                  </option>
                )
              )}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-2.5 px-3">Allocation ID &amp; Time</th>
                <th className="py-2.5 px-3">Resource &amp; Quantity</th>
                <th className="py-2.5 px-3">Target Village &amp; Priority</th>
                <th className="py-2.5 px-3">Engine Rationale</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Approval / Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredHistory.map((alc) => (
                <tr key={alc.id} className="hover:bg-slate-50">
                  <td className="py-3 px-3 font-mono whitespace-nowrap">
                    <div className="font-bold text-slate-900">{alc.id}</div>
                    <div className="text-[11px] text-slate-500">
                      {alc.allocatedAt}
                    </div>
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-semibold text-slate-900">
                      {alc.resourceName}
                    </div>
                    <div className="font-mono font-bold text-blue-700">
                      {alc.quantity.toLocaleString()} {alc.unit}
                    </div>
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-semibold text-slate-900">
                      {alc.targetVillage}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {alc.targetDistrict} · Priority {alc.priorityScore}/100
                    </div>
                  </td>
                  <td className="py-3 px-3 max-w-md text-slate-600">
                    <div>{alc.rationale}</div>
                    <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                      Engine: {alc.engineType}
                    </div>
                  </td>
                  <td className="py-3 px-3 font-mono font-semibold whitespace-nowrap">
                    <span
                      className={
                        alc.status === 'RECOMMENDED'
                          ? 'text-amber-700'
                          : alc.status === 'DISPATCHED'
                          ? 'text-blue-700'
                          : 'text-emerald-700'
                      }
                    >
                      {alc.status}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right whitespace-nowrap">
                    {alc.status === 'RECOMMENDED' && (
                      <button
                        type="button"
                        disabled={busyActionId === alc.id}
                        onClick={() =>
                          handleUpdateExistingAllocationStatus(
                            alc,
                            'DISPATCHED'
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Approve &amp; Dispatch</span>
                      </button>
                    )}
                    {alc.status === 'DISPATCHED' && (
                      <button
                        type="button"
                        disabled={busyActionId === alc.id}
                        onClick={() =>
                          handleUpdateExistingAllocationStatus(alc, 'DELIVERED')
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md cursor-pointer"
                      >
                        <Truck className="w-3.5 h-3.5" />
                        <span>Mark Delivered</span>
                      </button>
                    )}
                    {alc.status === 'DELIVERED' && (
                      <span className="text-[11px] font-mono text-slate-400">
                        Verified On-Site
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
