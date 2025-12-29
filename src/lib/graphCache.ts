// IndexedDB utility for caching road network graph data
// This eliminates the need to fetch from Overpass API on every page load

const DB_NAME = 'pathfinder-cache';
const DB_VERSION = 1;
const STORE_NAME = 'graphs';

interface CachedGraph {
    id: string;
    timestamp: number;
    nodes: Array<{ id: string; lat: number; lng: number }>;
    edges: Array<{ from: string; to: string; distance: number }>;
}

// Open IndexedDB connection
function openDB(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);

        request.onupgradeneeded = (event) => {
            const db = (event.target as IDBOpenDBRequest).result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME, { keyPath: 'id' });
            }
        };
    });
}

// Save graph to IndexedDB
export async function saveGraphToCache(
    graphId: string,
    nodes: Map<string, { id: string; lat: number; lng: number; neighbors: Map<string, number> }>
): Promise<void> {
    try {
        const db = await openDB();

        // Convert Map to serializable arrays
        const nodesArray: CachedGraph['nodes'] = [];
        const edgesArray: CachedGraph['edges'] = [];

        for (const node of nodes.values()) {
            nodesArray.push({ id: node.id, lat: node.lat, lng: node.lng });
            for (const [neighborId, distance] of node.neighbors) {
                edgesArray.push({ from: node.id, to: neighborId, distance });
            }
        }

        const cachedGraph: CachedGraph = {
            id: graphId,
            timestamp: Date.now(),
            nodes: nodesArray,
            edges: edgesArray,
        };

        return new Promise((resolve, reject) => {
            const transaction = db.transaction(STORE_NAME, 'readwrite');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.put(cachedGraph);

            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                console.log(`Graph cached: ${nodesArray.length} nodes, ${edgesArray.length} edges`);
                resolve();
            };
        });
    } catch (error) {
        console.warn('Failed to cache graph:', error);
    }
}

// Load graph from IndexedDB
export async function loadGraphFromCache(
    graphId: string,
    maxAgeMs: number = 24 * 60 * 60 * 1000 // Default: 24 hours
): Promise<{ nodes: CachedGraph['nodes']; edges: CachedGraph['edges'] } | null> {
    try {
        const db = await openDB();

        return new Promise((resolve, reject) => {
            const transaction = db.transaction(STORE_NAME, 'readonly');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.get(graphId);

            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                const cached = request.result as CachedGraph | undefined;

                if (!cached) {
                    console.log('No cached graph found');
                    resolve(null);
                    return;
                }

                // Check if cache is too old
                const age = Date.now() - cached.timestamp;
                if (age > maxAgeMs) {
                    console.log('Cached graph expired');
                    resolve(null);
                    return;
                }

                console.log(`Loaded cached graph: ${cached.nodes.length} nodes, ${cached.edges.length} edges`);
                resolve({ nodes: cached.nodes, edges: cached.edges });
            };
        });
    } catch (error) {
        console.warn('Failed to load cached graph:', error);
        return null;
    }
}

// Clear all cached graphs
export async function clearGraphCache(): Promise<void> {
    try {
        const db = await openDB();

        return new Promise((resolve, reject) => {
            const transaction = db.transaction(STORE_NAME, 'readwrite');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.clear();

            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                console.log('Graph cache cleared');
                resolve();
            };
        });
    } catch (error) {
        console.warn('Failed to clear cache:', error);
    }
}

// Check if IndexedDB is available
export function isIndexedDBAvailable(): boolean {
    return typeof indexedDB !== 'undefined';
}
