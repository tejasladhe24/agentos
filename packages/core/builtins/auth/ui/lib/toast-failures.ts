type NotificationsLike = {
  show: (message: string, level: 'info' | 'warning' | 'error') => Promise<void>;
};

/** Toast + rethrow so children still show their inline error. */
export function createToastFailures(notifications: NotificationsLike) {
  return <A extends unknown[], R>(action: (...args: A) => Promise<R>) =>
    async (...args: A): Promise<R> => {
      try {
        return await action(...args);
      } catch (err) {
        void notifications.show(
          err instanceof Error ? err.message : 'Account action failed',
          'error',
        );
        throw err;
      }
    };
}
