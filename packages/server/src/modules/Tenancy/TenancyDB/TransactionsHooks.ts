/**
 * Enumeration that represents transaction isolation levels for use with the {@link Transactional} annotation
 */
export enum IsolationLevel {
  /**
   * A constant indicating that dirty reads, non-repeatable reads and phantom reads can occur.
   */
  READ_UNCOMMITTED = 'read uncommitted',
  /**
   * A constant indicating that dirty reads are prevented; non-repeatable reads and phantom reads can occur.
   */
  READ_COMMITTED = 'read committed',
  /**
   * A constant indicating that dirty reads and non-repeatable reads are prevented; phantom reads can occur.
   */
  REPEATABLE_READ = 'repeatable read',
  /**
   * A constant indicating that dirty reads, non-repeatable reads and phantom reads are prevented.
   */
  SERIALIZABLE = 'serializable',
}

/**
 * @param {any} maybeTrx
 * @returns {maybeTrx is import('objection').TransactionOrKnex & { executionPromise: Promise<any> }}
 */
function checkIsTransaction(maybeTrx) {
  return Boolean(maybeTrx && maybeTrx.executionPromise);
}

/**
 * Wait for a transaction to be complete.
 * @param {import('objection').TransactionOrKnex} [trx]
 */
export async function waitForTransaction(trx) {
  return Promise.resolve(checkIsTransaction(trx) ? trx.executionPromise : null);
}

const afterCommitCallbacks = new WeakMap<object, Array<() => void>>();

/**
 * Run a callback only once the given transaction commits, the callback is
 * dropped if the transaction rolls back. Runs at once without a transaction.
 * @param {import('knex').Knex.Transaction | undefined} trx
 * @param {Function} callback
 */
export function runAfterCommit(trx, callback: () => void) {
  if (!trx || typeof trx.commit !== 'function') {
    callback();
    return;
  }
  let callbacks = afterCommitCallbacks.get(trx);

  if (!callbacks) {
    callbacks = [];
    afterCommitCallbacks.set(trx, callbacks);

    // The knex execution promise resolves on rollback too, so hook the
    // commit itself, and knex resolves commit() even when the COMMIT query
    // fails, so also wait for the execution promise to confirm it.
    const commit = trx.commit;
    trx.commit = async (...args) => {
      const result = await commit.apply(trx, args);
      try {
        await trx.executionPromise;
      } catch {
        return result;
      }
      afterCommitCallbacks.get(trx).forEach((cb) => {
        try {
          cb();
        } catch {
          // A post-commit side effect must not fail the committed transaction.
        }
      });
      return result;
    };
  }
  callbacks.push(callback);
}

/**
 * Run a callback when the transaction is done.
 * @param {import('objection').TransactionOrKnex | undefined} trx
 * @param {Function} callback
 */
export function runAfterTransaction(trx, callback) {
  waitForTransaction(trx).then(
    () => {
      // If transaction success, then run action
      return Promise.resolve(callback()).catch((error) => {
        setTimeout(() => {
          throw error;
        });
      });
    },
    () => {
      // Ignore transaction error
    },
  );
}
