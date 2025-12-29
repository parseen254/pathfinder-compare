// Haversine distance calculation between two coordinates
export function haversineDistance(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number
): number {
    const R = 6371; // Earth's radius in kilometers
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) *
        Math.cos(toRad(lat2)) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
}

function toRad(deg: number): number {
    return deg * (Math.PI / 180);
}

// Graph node representing an intersection
export interface GraphNode {
    id: string;
    lat: number;
    lng: number;
    neighbors: Map<string, number>; // neighbor id -> distance in km
}

// Graph representing the road network
export class RoadGraph {
    nodes: Map<string, GraphNode> = new Map();

    addNode(id: string, lat: number, lng: number): void {
        this.nodes.set(id, {
            id,
            lat,
            lng,
            neighbors: new Map(),
        });
    }

    addEdge(fromId: string, toId: string, bidirectional = true): void {
        const fromNode = this.nodes.get(fromId);
        const toNode = this.nodes.get(toId);
        if (!fromNode || !toNode) return;

        const distance = haversineDistance(
            fromNode.lat,
            fromNode.lng,
            toNode.lat,
            toNode.lng
        );

        fromNode.neighbors.set(toId, distance);
        if (bidirectional) {
            toNode.neighbors.set(fromId, distance);
        }
    }

    getNode(id: string): GraphNode | undefined {
        return this.nodes.get(id);
    }

    // Find nearest node to given coordinates
    findNearestNode(lat: number, lng: number): GraphNode | null {
        let nearest: GraphNode | null = null;
        let minDist = Infinity;

        for (const node of this.nodes.values()) {
            const dist = haversineDistance(lat, lng, node.lat, node.lng);
            if (dist < minDist) {
                minDist = dist;
                nearest = node;
            }
        }

        return nearest;
    }

    // Add a virtual point and connect it to the nearest road nodes
    addVirtualPoint(id: string, lat: number, lng: number, numConnections = 5): void {
        // Add the virtual node
        this.addNode(id, lat, lng);

        // Find the N nearest existing nodes and connect to them
        const distances: Array<{ nodeId: string; dist: number }> = [];

        for (const node of this.nodes.values()) {
            if (node.id === id) continue; // Skip self
            const dist = haversineDistance(lat, lng, node.lat, node.lng);
            distances.push({ nodeId: node.id, dist });
        }

        // Sort by distance and take the closest N
        distances.sort((a, b) => a.dist - b.dist);
        const nearest = distances.slice(0, numConnections);

        // Add edges to nearest nodes
        for (const { nodeId } of nearest) {
            this.addEdge(id, nodeId, true);
        }
    }
}

// Generate a grid-based road network for Nairobi, Kenya area
export function generateKenyaGraph(): RoadGraph {
    const graph = new RoadGraph();

    // Nairobi area bounds (roughly Westlands to Eastlands/Jomo Kenyatta Airport area)
    const minLat = -1.35;
    const maxLat = -1.15;
    const minLng = 36.70;
    const maxLng = 37.00;

    // Grid resolution
    const latSteps = 60;
    const lngSteps = 80;

    const latStep = (maxLat - minLat) / latSteps;
    const lngStep = (maxLng - minLng) / lngSteps;

    // Create grid nodes
    for (let i = 0; i <= latSteps; i++) {
        for (let j = 0; j <= lngSteps; j++) {
            const lat = minLat + i * latStep;
            const lng = minLng + j * lngStep;
            const id = `${i}-${j}`;

            // Add some randomness to simulate real road network
            const jitterLat = (Math.random() - 0.5) * latStep * 0.3;
            const jitterLng = (Math.random() - 0.5) * lngStep * 0.3;

            graph.addNode(id, lat + jitterLat, lng + jitterLng);
        }
    }

    // Create edges (4-connected grid with some diagonal connections)
    for (let i = 0; i <= latSteps; i++) {
        for (let j = 0; j <= lngSteps; j++) {
            const id = `${i}-${j}`;

            // Right neighbor
            if (j < lngSteps) {
                graph.addEdge(id, `${i}-${j + 1}`);
            }

            // Top neighbor
            if (i < latSteps) {
                graph.addEdge(id, `${i + 1}-${j}`);
            }

            // Add some diagonal connections (20% probability)
            if (Math.random() < 0.2 && i < latSteps && j < lngSteps) {
                graph.addEdge(id, `${i + 1}-${j + 1}`);
            }
            if (Math.random() < 0.2 && i < latSteps && j > 0) {
                graph.addEdge(id, `${i + 1}-${j - 1}`);
            }
        }
    }

    return graph;
}

// Kenya bounds for random point generation - matches Overpass query area
export const KENYA_BOUNDS = {
    minLat: -1.32,
    maxLat: -1.22,
    minLng: 36.76,
    maxLng: 36.90,
};

// Generate random point within Kenya bounds
export function getRandomKenyaPoint(): { lat: number; lng: number } {
    const lat = KENYA_BOUNDS.minLat + Math.random() * (KENYA_BOUNDS.maxLat - KENYA_BOUNDS.minLat);
    const lng = KENYA_BOUNDS.minLng + Math.random() * (KENYA_BOUNDS.maxLng - KENYA_BOUNDS.minLng);
    return { lat, lng };
}

// Build a road graph from OSM data
export function buildGraphFromOSM(osmData: {
    nodes: Map<number, { id: number; lat: number; lon: number }>;
    ways: Array<{ id: number; nodes: number[]; tags: Record<string, string | undefined> }>;
}): RoadGraph {
    const graph = new RoadGraph();

    // Track which OSM nodes are actually used in ways (intersections/endpoints)
    const usedNodes = new Set<number>();

    // First pass: identify all nodes used in ways
    for (const way of osmData.ways) {
        for (const nodeId of way.nodes) {
            usedNodes.add(nodeId);
        }
    }

    // Add nodes to graph
    for (const nodeId of usedNodes) {
        const osmNode = osmData.nodes.get(nodeId);
        if (osmNode) {
            graph.addNode(String(nodeId), osmNode.lat, osmNode.lon);
        }
    }

    // Add edges from ways
    for (const way of osmData.ways) {
        const nodes = way.nodes;
        for (let i = 0; i < nodes.length - 1; i++) {
            const fromId = String(nodes[i]);
            const toId = String(nodes[i + 1]);

            // Check if both nodes exist in our graph
            if (graph.getNode(fromId) && graph.getNode(toId)) {
                // Check for one-way streets
                const isOneway = way.tags.oneway === 'yes' ||
                    way.tags.highway === 'motorway' ||
                    way.tags.highway === 'motorway_link';
                graph.addEdge(fromId, toId, !isOneway);
            }
        }
    }

    console.log(`Built graph with ${graph.nodes.size} nodes`);
    return graph;
}

// Pathfinding result
export interface PathResult {
    path: GraphNode[];
    visitedNodes: GraphNode[];
    totalDistance: number;
}

// Binary Heap Priority Queue - O(log n) operations
class PriorityQueue<T> {
    private heap: { element: T; priority: number }[] = [];

    enqueue(element: T, priority: number): void {
        this.heap.push({ element, priority });
        this.bubbleUp(this.heap.length - 1);
    }

    dequeue(): T | undefined {
        if (this.heap.length === 0) return undefined;
        if (this.heap.length === 1) return this.heap.pop()!.element;

        const result = this.heap[0].element;
        this.heap[0] = this.heap.pop()!;
        this.bubbleDown(0);
        return result;
    }

    isEmpty(): boolean {
        return this.heap.length === 0;
    }

    private bubbleUp(index: number): void {
        while (index > 0) {
            const parentIndex = Math.floor((index - 1) / 2);
            if (this.heap[index].priority >= this.heap[parentIndex].priority) break;
            [this.heap[index], this.heap[parentIndex]] = [this.heap[parentIndex], this.heap[index]];
            index = parentIndex;
        }
    }

    private bubbleDown(index: number): void {
        const length = this.heap.length;
        while (true) {
            const leftChild = 2 * index + 1;
            const rightChild = 2 * index + 2;
            let smallest = index;

            if (leftChild < length && this.heap[leftChild].priority < this.heap[smallest].priority) {
                smallest = leftChild;
            }
            if (rightChild < length && this.heap[rightChild].priority < this.heap[smallest].priority) {
                smallest = rightChild;
            }

            if (smallest === index) break;
            [this.heap[index], this.heap[smallest]] = [this.heap[smallest], this.heap[index]];
            index = smallest;
        }
    }
}

// Dijkstra's Algorithm - Generator for step-by-step visualization
export function* dijkstraGenerator(
    graph: RoadGraph,
    startId: string,
    endId: string
): Generator<{ current: GraphNode; visited: GraphNode[] }, PathResult | null, unknown> {
    const distances = new Map<string, number>();
    const previous = new Map<string, string>();
    const visited = new Set<string>();
    const visitedNodes: GraphNode[] = [];
    const pq = new PriorityQueue<string>();

    // Initialize
    for (const node of graph.nodes.keys()) {
        distances.set(node, node === startId ? 0 : Infinity);
    }
    pq.enqueue(startId, 0);

    while (!pq.isEmpty()) {
        const currentId = pq.dequeue()!;

        if (visited.has(currentId)) continue;
        visited.add(currentId);

        const currentNode = graph.getNode(currentId);
        if (!currentNode) continue;

        visitedNodes.push(currentNode);

        // Yield current state for visualization
        yield { current: currentNode, visited: [...visitedNodes] };

        // Found the end
        if (currentId === endId) {
            const path = reconstructPath(graph, previous, endId);
            const totalDistance = distances.get(endId) || 0;
            return { path, visitedNodes, totalDistance };
        }

        // Explore neighbors
        for (const [neighborId, edgeDistance] of currentNode.neighbors) {
            if (visited.has(neighborId)) continue;

            const newDist = (distances.get(currentId) || 0) + edgeDistance;

            if (newDist < (distances.get(neighborId) || Infinity)) {
                distances.set(neighborId, newDist);
                previous.set(neighborId, currentId);
                pq.enqueue(neighborId, newDist);
            }
        }
    }

    return null; // No path found
}

// A* Algorithm with Haversine heuristic - Generator for visualization
export function* astarGenerator(
    graph: RoadGraph,
    startId: string,
    endId: string
): Generator<{ current: GraphNode; visited: GraphNode[] }, PathResult | null, unknown> {
    const endNode = graph.getNode(endId);
    if (!endNode) return null;

    const gScore = new Map<string, number>();
    const fScore = new Map<string, number>();
    const previous = new Map<string, string>();
    const visited = new Set<string>();
    const visitedNodes: GraphNode[] = [];
    const pq = new PriorityQueue<string>();

    // Heuristic function
    const h = (nodeId: string): number => {
        const node = graph.getNode(nodeId);
        if (!node) return Infinity;
        return haversineDistance(node.lat, node.lng, endNode.lat, endNode.lng);
    };

    // Initialize
    for (const node of graph.nodes.keys()) {
        gScore.set(node, node === startId ? 0 : Infinity);
        fScore.set(node, node === startId ? h(startId) : Infinity);
    }
    pq.enqueue(startId, h(startId));

    while (!pq.isEmpty()) {
        const currentId = pq.dequeue()!;

        if (visited.has(currentId)) continue;
        visited.add(currentId);

        const currentNode = graph.getNode(currentId);
        if (!currentNode) continue;

        visitedNodes.push(currentNode);

        // Yield current state for visualization
        yield { current: currentNode, visited: [...visitedNodes] };

        // Found the end
        if (currentId === endId) {
            const path = reconstructPath(graph, previous, endId);
            const totalDistance = gScore.get(endId) || 0;
            return { path, visitedNodes, totalDistance };
        }

        // Explore neighbors
        for (const [neighborId, edgeDistance] of currentNode.neighbors) {
            if (visited.has(neighborId)) continue;

            const tentativeG = (gScore.get(currentId) || 0) + edgeDistance;

            if (tentativeG < (gScore.get(neighborId) || Infinity)) {
                previous.set(neighborId, currentId);
                gScore.set(neighborId, tentativeG);
                const f = tentativeG + h(neighborId);
                fScore.set(neighborId, f);
                pq.enqueue(neighborId, f);
            }
        }
    }

    return null; // No path found
}

// Reconstruct path from previous map
function reconstructPath(
    graph: RoadGraph,
    previous: Map<string, string>,
    endId: string
): GraphNode[] {
    const path: GraphNode[] = [];
    let currentId: string | undefined = endId;

    while (currentId) {
        const node = graph.getNode(currentId);
        if (node) {
            path.unshift(node);
        }
        currentId = previous.get(currentId);
    }

    return path;
}

// Reconstruct bidirectional path from two previous maps
function reconstructBidirectionalPath(
    graph: RoadGraph,
    previousForward: Map<string, string>,
    previousBackward: Map<string, string>,
    meetingNode: string
): GraphNode[] {
    const path: GraphNode[] = [];

    // Build path from start to meeting point
    let currentId: string | undefined = meetingNode;
    const forwardPath: GraphNode[] = [];
    while (currentId) {
        const node = graph.getNode(currentId);
        if (node) forwardPath.unshift(node);
        currentId = previousForward.get(currentId);
    }

    // Build path from meeting point to end
    currentId = previousBackward.get(meetingNode);
    const backwardPath: GraphNode[] = [];
    while (currentId) {
        const node = graph.getNode(currentId);
        if (node) backwardPath.push(node);
        currentId = previousBackward.get(currentId);
    }

    return [...forwardPath, ...backwardPath];
}

// Bidirectional Dijkstra's Algorithm - searches from both ends
export function* bidirectionalDijkstraGenerator(
    graph: RoadGraph,
    startId: string,
    endId: string
): Generator<{ current: GraphNode; visited: GraphNode[] }, PathResult | null, unknown> {
    const distForward = new Map<string, number>();
    const distBackward = new Map<string, number>();
    const prevForward = new Map<string, string>();
    const prevBackward = new Map<string, string>();
    const visitedForward = new Set<string>();
    const visitedBackward = new Set<string>();
    const visitedNodes: GraphNode[] = [];
    const pqForward = new PriorityQueue<string>();
    const pqBackward = new PriorityQueue<string>();

    let bestPath: { distance: number; meetingNode: string } | null = null;

    // Initialize
    for (const nodeId of graph.nodes.keys()) {
        distForward.set(nodeId, nodeId === startId ? 0 : Infinity);
        distBackward.set(nodeId, nodeId === endId ? 0 : Infinity);
    }
    pqForward.enqueue(startId, 0);
    pqBackward.enqueue(endId, 0);

    let iteration = 0;

    while (!pqForward.isEmpty() || !pqBackward.isEmpty()) {
        // Alternate between forward and backward search
        const useForward = iteration % 2 === 0 && !pqForward.isEmpty();
        const useBackward = iteration % 2 === 1 && !pqBackward.isEmpty();
        iteration++;

        if (useForward && !pqForward.isEmpty()) {
            const currentId = pqForward.dequeue()!;
            if (visitedForward.has(currentId)) continue;
            visitedForward.add(currentId);

            const currentNode = graph.getNode(currentId);
            if (!currentNode) continue;

            visitedNodes.push(currentNode);
            yield { current: currentNode, visited: [...visitedNodes] };

            // Check if we've met the backward search
            if (visitedBackward.has(currentId)) {
                const totalDist = (distForward.get(currentId) || 0) + (distBackward.get(currentId) || 0);
                if (!bestPath || totalDist < bestPath.distance) {
                    bestPath = { distance: totalDist, meetingNode: currentId };
                }
            }

            // Early termination check
            if (bestPath && (distForward.get(currentId) || 0) >= bestPath.distance) {
                const path = reconstructBidirectionalPath(graph, prevForward, prevBackward, bestPath.meetingNode);
                return { path, visitedNodes, totalDistance: bestPath.distance };
            }

            // Expand neighbors
            for (const [neighborId, edgeDist] of currentNode.neighbors) {
                if (visitedForward.has(neighborId)) continue;
                const newDist = (distForward.get(currentId) || 0) + edgeDist;
                if (newDist < (distForward.get(neighborId) || Infinity)) {
                    distForward.set(neighborId, newDist);
                    prevForward.set(neighborId, currentId);
                    pqForward.enqueue(neighborId, newDist);
                }
            }
        }

        if (useBackward && !pqBackward.isEmpty()) {
            const currentId = pqBackward.dequeue()!;
            if (visitedBackward.has(currentId)) continue;
            visitedBackward.add(currentId);

            const currentNode = graph.getNode(currentId);
            if (!currentNode) continue;

            visitedNodes.push(currentNode);
            yield { current: currentNode, visited: [...visitedNodes] };

            // Check if we've met the forward search
            if (visitedForward.has(currentId)) {
                const totalDist = (distForward.get(currentId) || 0) + (distBackward.get(currentId) || 0);
                if (!bestPath || totalDist < bestPath.distance) {
                    bestPath = { distance: totalDist, meetingNode: currentId };
                }
            }

            // Early termination check
            if (bestPath && (distBackward.get(currentId) || 0) >= bestPath.distance) {
                const path = reconstructBidirectionalPath(graph, prevForward, prevBackward, bestPath.meetingNode);
                return { path, visitedNodes, totalDistance: bestPath.distance };
            }

            // Expand neighbors (backwards = incoming edges, but since bidirectional edges, same as outgoing)
            for (const [neighborId, edgeDist] of currentNode.neighbors) {
                if (visitedBackward.has(neighborId)) continue;
                const newDist = (distBackward.get(currentId) || 0) + edgeDist;
                if (newDist < (distBackward.get(neighborId) || Infinity)) {
                    distBackward.set(neighborId, newDist);
                    prevBackward.set(neighborId, currentId);
                    pqBackward.enqueue(neighborId, newDist);
                }
            }
        }

        // Handle case where one queue is empty
        if (pqForward.isEmpty() && pqBackward.isEmpty()) break;
    }

    if (bestPath) {
        const path = reconstructBidirectionalPath(graph, prevForward, prevBackward, bestPath.meetingNode);
        return { path, visitedNodes, totalDistance: bestPath.distance };
    }

    return null;
}

// Landmark-based A* (ALT Algorithm) - uses precomputed landmark distances
export function* astarLandmarkGenerator(
    graph: RoadGraph,
    startId: string,
    endId: string,
    landmarks: Map<string, Map<string, number>> // landmark_id -> (node_id -> distance)
): Generator<{ current: GraphNode; visited: GraphNode[] }, PathResult | null, unknown> {
    const endNode = graph.getNode(endId);
    if (!endNode) return null;

    const gScore = new Map<string, number>();
    const fScore = new Map<string, number>();
    const previous = new Map<string, string>();
    const visited = new Set<string>();
    const visitedNodes: GraphNode[] = [];
    const pq = new PriorityQueue<string>();

    // Enhanced heuristic using landmarks (triangle inequality)
    const h = (nodeId: string): number => {
        const node = graph.getNode(nodeId);
        if (!node) return Infinity;

        // Base: Haversine distance (always admissible)
        let maxH = haversineDistance(node.lat, node.lng, endNode.lat, endNode.lng);

        // Enhance with landmarks
        for (const [, landmarkDists] of landmarks) {
            const distFromNode = landmarkDists.get(nodeId) ?? Infinity;
            const distFromEnd = landmarkDists.get(endId) ?? Infinity;

            if (distFromNode !== Infinity && distFromEnd !== Infinity) {
                // Triangle inequality: |dist(node, landmark) - dist(end, landmark)| <= dist(node, end)
                const lowerBound = Math.abs(distFromNode - distFromEnd);
                maxH = Math.max(maxH, lowerBound);
            }
        }

        return maxH;
    };

    // Initialize
    for (const nodeId of graph.nodes.keys()) {
        gScore.set(nodeId, nodeId === startId ? 0 : Infinity);
        fScore.set(nodeId, nodeId === startId ? h(startId) : Infinity);
    }
    pq.enqueue(startId, h(startId));

    while (!pq.isEmpty()) {
        const currentId = pq.dequeue()!;

        if (visited.has(currentId)) continue;
        visited.add(currentId);

        const currentNode = graph.getNode(currentId);
        if (!currentNode) continue;

        visitedNodes.push(currentNode);
        yield { current: currentNode, visited: [...visitedNodes] };

        // Found the end
        if (currentId === endId) {
            const path = reconstructPath(graph, previous, endId);
            const totalDistance = gScore.get(endId) || 0;
            return { path, visitedNodes, totalDistance };
        }

        // Explore neighbors
        for (const [neighborId, edgeDistance] of currentNode.neighbors) {
            if (visited.has(neighborId)) continue;

            const tentativeG = (gScore.get(currentId) || 0) + edgeDistance;

            if (tentativeG < (gScore.get(neighborId) || Infinity)) {
                previous.set(neighborId, currentId);
                gScore.set(neighborId, tentativeG);
                const f = tentativeG + h(neighborId);
                fScore.set(neighborId, f);
                pq.enqueue(neighborId, f);
            }
        }
    }

    return null;
}

// Bidirectional A* with Landmark heuristics - ultimate optimization
export function* bidirectionalAstarGenerator(
    graph: RoadGraph,
    startId: string,
    endId: string,
    landmarks: Map<string, Map<string, number>>
): Generator<{ current: GraphNode; visited: GraphNode[] }, PathResult | null, unknown> {
    const startNode = graph.getNode(startId);
    const endNode = graph.getNode(endId);
    if (!startNode || !endNode) return null;

    const gForward = new Map<string, number>();
    const gBackward = new Map<string, number>();
    const prevForward = new Map<string, string>();
    const prevBackward = new Map<string, string>();
    const visitedForward = new Set<string>();
    const visitedBackward = new Set<string>();
    const visitedNodes: GraphNode[] = [];
    const pqForward = new PriorityQueue<string>();
    const pqBackward = new PriorityQueue<string>();

    let bestPath: { distance: number; meetingNode: string } | null = null;

    // Heuristic functions using landmarks
    const hForward = (nodeId: string): number => {
        const node = graph.getNode(nodeId);
        if (!node) return Infinity;
        let maxH = haversineDistance(node.lat, node.lng, endNode.lat, endNode.lng);
        for (const [, landmarkDists] of landmarks) {
            const distFromNode = landmarkDists.get(nodeId) ?? Infinity;
            const distFromEnd = landmarkDists.get(endId) ?? Infinity;
            if (distFromNode !== Infinity && distFromEnd !== Infinity) {
                maxH = Math.max(maxH, Math.abs(distFromNode - distFromEnd));
            }
        }
        return maxH;
    };

    const hBackward = (nodeId: string): number => {
        const node = graph.getNode(nodeId);
        if (!node) return Infinity;
        let maxH = haversineDistance(node.lat, node.lng, startNode.lat, startNode.lng);
        for (const [, landmarkDists] of landmarks) {
            const distFromNode = landmarkDists.get(nodeId) ?? Infinity;
            const distFromStart = landmarkDists.get(startId) ?? Infinity;
            if (distFromNode !== Infinity && distFromStart !== Infinity) {
                maxH = Math.max(maxH, Math.abs(distFromNode - distFromStart));
            }
        }
        return maxH;
    };

    // Initialize
    for (const nodeId of graph.nodes.keys()) {
        gForward.set(nodeId, nodeId === startId ? 0 : Infinity);
        gBackward.set(nodeId, nodeId === endId ? 0 : Infinity);
    }
    pqForward.enqueue(startId, hForward(startId));
    pqBackward.enqueue(endId, hBackward(endId));

    let iteration = 0;

    while (!pqForward.isEmpty() || !pqBackward.isEmpty()) {
        const useForward = iteration % 2 === 0 && !pqForward.isEmpty();
        const useBackward = iteration % 2 === 1 && !pqBackward.isEmpty();
        iteration++;

        if (useForward && !pqForward.isEmpty()) {
            const currentId = pqForward.dequeue()!;
            if (visitedForward.has(currentId)) continue;
            visitedForward.add(currentId);

            const currentNode = graph.getNode(currentId);
            if (!currentNode) continue;

            visitedNodes.push(currentNode);
            yield { current: currentNode, visited: [...visitedNodes] };

            // Check meeting point
            if (visitedBackward.has(currentId)) {
                const totalDist = (gForward.get(currentId) || 0) + (gBackward.get(currentId) || 0);
                if (!bestPath || totalDist < bestPath.distance) {
                    bestPath = { distance: totalDist, meetingNode: currentId };
                }
            }

            // Early termination
            if (bestPath && (gForward.get(currentId) || 0) + hForward(currentId) >= bestPath.distance) {
                const path = reconstructBidirectionalPath(graph, prevForward, prevBackward, bestPath.meetingNode);
                return { path, visitedNodes, totalDistance: bestPath.distance };
            }

            // Expand neighbors
            for (const [neighborId, edgeDist] of currentNode.neighbors) {
                if (visitedForward.has(neighborId)) continue;
                const tentativeG = (gForward.get(currentId) || 0) + edgeDist;
                if (tentativeG < (gForward.get(neighborId) || Infinity)) {
                    gForward.set(neighborId, tentativeG);
                    prevForward.set(neighborId, currentId);
                    pqForward.enqueue(neighborId, tentativeG + hForward(neighborId));
                }
            }
        }

        if (useBackward && !pqBackward.isEmpty()) {
            const currentId = pqBackward.dequeue()!;
            if (visitedBackward.has(currentId)) continue;
            visitedBackward.add(currentId);

            const currentNode = graph.getNode(currentId);
            if (!currentNode) continue;

            visitedNodes.push(currentNode);
            yield { current: currentNode, visited: [...visitedNodes] };

            // Check meeting point
            if (visitedForward.has(currentId)) {
                const totalDist = (gForward.get(currentId) || 0) + (gBackward.get(currentId) || 0);
                if (!bestPath || totalDist < bestPath.distance) {
                    bestPath = { distance: totalDist, meetingNode: currentId };
                }
            }

            // Early termination
            if (bestPath && (gBackward.get(currentId) || 0) + hBackward(currentId) >= bestPath.distance) {
                const path = reconstructBidirectionalPath(graph, prevForward, prevBackward, bestPath.meetingNode);
                return { path, visitedNodes, totalDistance: bestPath.distance };
            }

            // Expand neighbors
            for (const [neighborId, edgeDist] of currentNode.neighbors) {
                if (visitedBackward.has(neighborId)) continue;
                const tentativeG = (gBackward.get(currentId) || 0) + edgeDist;
                if (tentativeG < (gBackward.get(neighborId) || Infinity)) {
                    gBackward.set(neighborId, tentativeG);
                    prevBackward.set(neighborId, currentId);
                    pqBackward.enqueue(neighborId, tentativeG + hBackward(neighborId));
                }
            }
        }

        if (pqForward.isEmpty() && pqBackward.isEmpty()) break;
    }

    if (bestPath) {
        const path = reconstructBidirectionalPath(graph, prevForward, prevBackward, bestPath.meetingNode);
        return { path, visitedNodes, totalDistance: bestPath.distance };
    }

    return null;
}

// Compute distances from a single source to all nodes (for landmark preprocessing)
export function computeDistancesFromSource(
    graph: RoadGraph,
    sourceId: string
): Map<string, number> {
    const distances = new Map<string, number>();
    const visited = new Set<string>();
    const pq = new PriorityQueue<string>();

    for (const nodeId of graph.nodes.keys()) {
        distances.set(nodeId, nodeId === sourceId ? 0 : Infinity);
    }
    pq.enqueue(sourceId, 0);

    while (!pq.isEmpty()) {
        const currentId = pq.dequeue()!;
        if (visited.has(currentId)) continue;
        visited.add(currentId);

        const currentNode = graph.getNode(currentId);
        if (!currentNode) continue;

        for (const [neighborId, edgeDist] of currentNode.neighbors) {
            if (visited.has(neighborId)) continue;
            const newDist = (distances.get(currentId) || 0) + edgeDist;
            if (newDist < (distances.get(neighborId) || Infinity)) {
                distances.set(neighborId, newDist);
                pq.enqueue(neighborId, newDist);
            }
        }
    }

    return distances;
}

// Select and precompute landmark distances
export function precomputeLandmarks(
    graph: RoadGraph,
    numLandmarks: number = 8
): Map<string, Map<string, number>> {
    const landmarks = new Map<string, Map<string, number>>();
    const nodeIds = Array.from(graph.nodes.keys());

    if (nodeIds.length === 0) return landmarks;

    // Select landmarks evenly distributed by index (simple strategy)
    const step = Math.floor(nodeIds.length / numLandmarks);
    const selectedLandmarks: string[] = [];

    for (let i = 0; i < numLandmarks && i * step < nodeIds.length; i++) {
        selectedLandmarks.push(nodeIds[i * step]);
    }

    console.log(`Computing distances for ${selectedLandmarks.length} landmarks...`);

    for (const landmarkId of selectedLandmarks) {
        const distances = computeDistancesFromSource(graph, landmarkId);
        landmarks.set(landmarkId, distances);
    }

    console.log('Landmark distances computed');
    return landmarks;
}
