import { configureLogging } from "@ares/utilities-logging";

const H5b = " (message_key, type, session_id) VALUES (?, ?, ?)";
const Y9q = "INSERT INTO errors";
const R3k = "INSERT INTO logs";
const L2p = " (stack, log_id) VALUES (?, ?)";
const S1a = "INSERT INTO sessions";
const S2b = " (ares_identifier, payload) VALUES (?, ?)";

const X9v = ' (feature_use_id, error_id) VALUES (?, ?)';
const K2m = ' SET open_transaction_failed = 1 WHERE id = ?';
const Q8w = ' SET rollback_failed = 1 WHERE id = ?';
const B4t = ' VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)';
const N7y = 'INSERT INTO errors';
const V1h = 'INSERT INTO feature_uses';
const C6j = ' SET rollback_snapshot = ? WHERE id = ?';
const Z3p = 'UPDATE feature_uses';
const M5x = ' (stack, error_code) VALUES (?, ?)';
const F8d = ' (feature_name, version, uuid, type, input_payload, stack, step, session_id, caller_feature_use_id)';
const G2r = 'INSERT INTO feature_errors';
const J9k = 'UPDATE feature_uses';
const P4s = ' SET execution_failed = 1 WHERE id = ?';

export class ReactNativeSystemTracker {
  /**
   * @param {Object} dbInstance - Un'istanza del database di react-native-sqlite-storage (o libreria simile con interfaccia compatibile executeSql)
   */
  constructor(dbInstance) {
    if (!dbInstance) {
      throw new Error("System DB instance is required for React Native Tracker");
    }
    
    this.db = dbInstance;
    this.currentSessionId = null;
    
    this._configureConsoleLogging();
  }

  _configureConsoleLogging() {
    const originalConsole = {
      log: console.log.bind(console),
      info: console.info.bind(console),
      warn: console.warn.bind(console),
      error: console.error.bind(console),
      debug: console.debug.bind(console),
    };

    configureLogging({
      writer: (level, ...args) => {
        if (originalConsole[level]) {
          originalConsole[level](...args);
        } else {
          originalConsole.log(...args);
        }

        let dbType = "info";
        if (level === "warn") {dbType = "warning";}
        if (level === "error") {dbType = "error";}
        if (level === "debug") {dbType = "debug";}

        const errorObj = args.find(
          (a) =>
            a && typeof a === "object" && a.name && a.message && a.stack,
        );

        const message = args
          .map((a) => {
            if (typeof a === "object") {
              if (a && a.name && a.message) {return a.message;}
              return JSON.stringify(a);
            }
            return String(a);
          })
          .join(" ");

        // In React Native usiamo un'esecuzione "fire and forget" per i log della console
        // per non bloccare il thread
        this.db.executeSql(R3k + H5b, [message, dbType, this.currentSessionId || null])
          .then(([resultSet]) => {
            if (errorObj && resultSet.insertId) {
              this.db.executeSql(Y9q + L2p, [errorObj.stack || errorObj.message, resultSet.insertId]).catch(() => {});
            }
          })
          .catch(() => {});
      },
    });
  }

  /**
   * @param {string} sessionId
   * @param {Object} data
   * @param {Object} metadata
   * @returns {Promise<number|string|null>}
   */
  async trackSession(sessionId, data, metadata) {
    try {
      const [resultSet] = await this.db.executeSql(S1a + S2b, [sessionId, JSON.stringify({data, metadata})]);
      this.currentSessionId = resultSet.insertId;
      return resultSet.insertId;
    } catch (e) {
      console.error("Tracker Session Error:", e);
      return null;
    }
  }

  /**
   * @param {string} name
   * @param {string} version
   * @param {string} uuid
   * @param {string} constructorName
   * @param {Object} data
   * @param {Array} stack
   * @param {number} step
   * @param {number|string|null} callerFeatureUseId
   * @returns {Promise<number|string|null>}
   */
  async trackFeatureUseStart(name, version, uuid, constructorName, data, stack, step, callerFeatureUseId) {
    try {
      const payloadStr = JSON.stringify(data);
      const params = [name, version, uuid, constructorName, payloadStr, JSON.stringify(stack), step, this.currentSessionId || null, callerFeatureUseId];
      const [resultSet] = await this.db.executeSql(V1h + F8d + B4t, params);
      return resultSet.insertId;
    } catch (e) {
      console.error("Tracker Feature Start Error:", e);
      return null;
    }
  }

  /**
   * @param {number|string|null} featureUseId
   * @param {Object|Array} snapshot
   * @returns {Promise<void>}
   */
  async trackFeatureRollbackSnapshot(featureUseId, snapshot) {
    if (!featureUseId) {return;}
    try {
      const snapStr = JSON.stringify(snapshot);
      await this.db.executeSql(J9k + C6j, [snapStr, featureUseId]);
    }
            // eslint-disable-next-line no-unused-vars
            catch (e) { /* ignored */ }
  }

  /**
   * @param {number|string|null} featureUseId
   * @param {boolean} transactionOpened
   * @param {Error} error
   * @returns {Promise<void>}
   */
  async trackFeatureFailure(featureUseId, transactionOpened, error) {
    if (!featureUseId) {return;}
    try {
      const updateQuery = transactionOpened ? (Z3p + P4s) : (Z3p + K2m);
      await this.db.executeSql(updateQuery, [featureUseId]);
      
      const [errResult] = await this.db.executeSql(N7y + M5x, [error.stack || error.message, error.code || 'UNKNOWN']);
      
      await this.db.executeSql(G2r + X9v, [featureUseId, errResult.insertId]);
    }
            // eslint-disable-next-line no-unused-vars
            catch (e) { /* ignored */ }
  }

  /**
   * @param {number|string|null} featureUseId
   * @returns {Promise<void>}
   */
  async trackFeatureRollbackFailure(featureUseId) {
    if (!featureUseId) {return;}
    try {
      await this.db.executeSql(Z3p + Q8w, [featureUseId]);
    }
            // eslint-disable-next-line no-unused-vars
            catch (e) { /* ignored */ }
  }
}
