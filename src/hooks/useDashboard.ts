import { useCallback, useEffect, useRef, useState } from "react";
import { taskService } from "../services/taskService";
import type { DashboardData } from "../types/models";

export function useDashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const refresh = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    try {
      const result = await taskService.getDashboardData();
      if (requestId === requestIdRef.current) {
        setData(result);
        setError(null);
      }
      return result;
    } catch (reason) {
      if (requestId === requestIdRef.current) {
        setError(`Não foi possível carregar o dashboard: ${String(reason)}`);
      }
      throw reason;
    } finally {
      if (requestId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void refresh().catch(() => undefined);
  }, [refresh]);

  return { data, isLoading, error, refresh };
}
