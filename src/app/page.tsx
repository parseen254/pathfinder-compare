'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import dynamic from 'next/dynamic';
import {
  generateKenyaGraph,
  buildGraphFromOSM,
  getRandomKenyaPoint,
  getRandomRoadNode,
  RoadGraph,
  type GraphNode,
  type PathResult,
} from '@/lib/pathfinding';
import { fetchRoadNetwork, NAIROBI_BOUNDS } from '@/lib/overpass';

// Dynamic import for MapPanel to avoid SSR issues with maplibre-gl
const MapPanel = dynamic(() => import('@/components/MapPanel'), {
  ssr: false,
  loading: () => (
    <div className="map-panel">
      <div className="stats-header">
        <div className="algorithm-title">Loading...</div>
        <div className="stats-group">
          <div className="stat-item">
            <span className="stat-label">Visited Nodes</span>
            <span className="stat-value pending">--</span>
          </div>
          <div className="stat-item">
            <span className="stat-label">Distance</span>
            <span className="stat-value pending">--</span>
          </div>
        </div>
      </div>
      <div className="map-container" style={{ background: 'var(--bg-panel)' }}>
        <div className="loading-overlay">
          <div className="loading-spinner" />
        </div>
      </div>
    </div>
  ),
});

// Default start and end points for Nairobi, Kenya (within bounds)
const DEFAULT_START = { lat: -1.30, lng: 36.78 }; // Westlands area
const DEFAULT_END = { lat: -1.24, lng: 36.88 };   // CBD/Eastlands area

export default function Home() {
  // Graph reference
  const graphRef = useRef<RoadGraph | null>(null);

  // Loading state for road network
  const [isLoadingGraph, setIsLoadingGraph] = useState(true);
  const [graphError, setGraphError] = useState<string | null>(null);

  // Algorithm options
  const [useBidirectional, setUseBidirectional] = useState(true);

  // State for both panels
  const [dijkstraState, setDijkstraState] = useState<{
    visitedNodes: GraphNode[];
    pathNodes: GraphNode[];
    totalDistance: number | null;
    elapsedTime: number | null;
    isRunning: boolean;
  }>({
    visitedNodes: [],
    pathNodes: [],
    totalDistance: null,
    elapsedTime: null,
    isRunning: false,
  });

  const [astarState, setAstarState] = useState<{
    visitedNodes: GraphNode[];
    pathNodes: GraphNode[];
    totalDistance: number | null;
    elapsedTime: number | null;
    isRunning: boolean;
  }>({
    visitedNodes: [],
    pathNodes: [],
    totalDistance: null,
    elapsedTime: null,
    isRunning: false,
  });

  // Points
  const [startPoint, setStartPoint] = useState(DEFAULT_START);
  const [endPoint, setEndPoint] = useState(DEFAULT_END);

  // Synced view state - Nairobi, Kenya
  const [viewState, setViewState] = useState({
    longitude: 36.85,
    latitude: -1.25,
    zoom: 11,
  });

  // Running state
  const [isRunning, setIsRunning] = useState(false);
  const animationRef = useRef<number | null>(null);

  // Landmarks for A* optimization
  const landmarksRef = useRef<Map<string, Map<string, number>> | null>(null);

  // Initialize graph from cache or OpenStreetMap data on mount
  useEffect(() => {
    const loadRoadNetwork = async () => {
      setIsLoadingGraph(true);
      setGraphError(null);

      const cacheKey = 'nairobi-roads-v2';

      try {
        // Try to load from IndexedDB cache first
        const { loadGraphFromCache, saveGraphToCache, isIndexedDBAvailable } = await import('@/lib/graphCache');

        if (isIndexedDBAvailable()) {
          const cached = await loadGraphFromCache(cacheKey);

          if (cached) {
            console.log('Loading graph from cache...');
            const graph = new (await import('@/lib/pathfinding')).RoadGraph();

            // Reconstruct graph from cached data
            for (const node of cached.nodes) {
              graph.addNode(node.id, node.lat, node.lng);
            }
            for (const edge of cached.edges) {
              const fromNode = graph.getNode(edge.from);
              if (fromNode) {
                fromNode.neighbors.set(edge.to, edge.distance);
              }
            }

            graphRef.current = graph;
            console.log('Graph loaded from cache!');

            // Precompute landmarks in background
            const { precomputeLandmarks } = await import('@/lib/pathfinding');
            landmarksRef.current = precomputeLandmarks(graph, 8);

            setIsLoadingGraph(false);
            return;
          }
        }

        // Fetch from Overpass API
        console.log('Fetching road network from OpenStreetMap...');
        const osmData = await fetchRoadNetwork(
          NAIROBI_BOUNDS.minLat,
          NAIROBI_BOUNDS.minLng,
          NAIROBI_BOUNDS.maxLat,
          NAIROBI_BOUNDS.maxLng
        );

        console.log('Building graph from OSM data...');
        graphRef.current = buildGraphFromOSM(osmData);
        console.log('Road network ready!');

        // Cache the graph for next time
        if (isIndexedDBAvailable() && graphRef.current) {
          await saveGraphToCache(cacheKey, graphRef.current.nodes);
        }

        // Precompute landmarks
        if (graphRef.current) {
          const { precomputeLandmarks } = await import('@/lib/pathfinding');
          landmarksRef.current = precomputeLandmarks(graphRef.current, 8);
        }
      } catch (error) {
        console.error('Failed to fetch road network:', error);
        setGraphError('Using offline network');
        // Fallback to synthetic graph
        graphRef.current = generateKenyaGraph();

        // Still compute landmarks for fallback
        if (graphRef.current) {
          const { precomputeLandmarks } = await import('@/lib/pathfinding');
          landmarksRef.current = precomputeLandmarks(graphRef.current, 8);
        }
      } finally {
        setIsLoadingGraph(false);
      }
    };

    loadRoadNetwork();
  }, []);

  // Handle map move for sync
  const handleMapMove = useCallback(
    (newViewState: { longitude: number; latitude: number; zoom: number }) => {
      setViewState(newViewState);
    },
    []
  );

  // Run both algorithms
  const runAlgorithms = useCallback(async () => {
    const graph = graphRef.current;
    if (!graph || isRunning) return;

    // Find nearest actual road nodes
    const startNode = graph.findNearestNode(startPoint.lat, startPoint.lng);
    const endNode = graph.findNearestNode(endPoint.lat, endPoint.lng);

    if (!startNode || !endNode) {
      console.error("Could not find nearest road nodes");
      return;
    }

    // Snap the UI markers to valid nodes so user sees exactly where path starts/ends
    setStartPoint({ lat: startNode.lat, lng: startNode.lng });
    setEndPoint({ lat: endNode.lat, lng: endNode.lng });

    // Use the actual graph node IDs
    const startId = startNode.id;
    const endId = endNode.id;

    setIsRunning(true);

    // Track start times for each algorithm
    const dijkstraStartTime = performance.now();
    const astarStartTime = performance.now();
    let dijkstraEndTime: number | null = null;
    let astarEndTime: number | null = null;

    // Reset states
    setDijkstraState({
      visitedNodes: [],
      pathNodes: [],
      totalDistance: null,
      elapsedTime: null,
      isRunning: true,
    });
    setAstarState({
      visitedNodes: [],
      pathNodes: [],
      totalDistance: null,
      elapsedTime: null,
      isRunning: true,
    });

    // Create generators - select algorithm based on toggle
    const {
      dijkstraGenerator,
      bidirectionalDijkstraGenerator,
      astarGenerator,
      astarLandmarkGenerator,
      bidirectionalAstarGenerator
    } = await import('@/lib/pathfinding');

    const landmarks = landmarksRef.current;

    // Select Dijkstra variant
    const dijkstraGen = useBidirectional
      ? bidirectionalDijkstraGenerator(graph, startId, endId)
      : dijkstraGenerator(graph, startId, endId);

    // Select A* variant
    let astarGen;
    if (useBidirectional && landmarks && landmarks.size > 0) {
      astarGen = bidirectionalAstarGenerator(graph, startId, endId, landmarks);
    } else if (landmarks && landmarks.size > 0) {
      astarGen = astarLandmarkGenerator(graph, startId, endId, landmarks);
    } else {
      astarGen = astarGenerator(graph, startId, endId);
    }

    let dijkstraDone = false;
    let astarDone = false;
    let dijkstraResult: PathResult | null = null;
    let astarResult: PathResult | null = null;

    // Animation speed (nodes per frame)
    const nodesPerFrame = 50;

    const animate = () => {
      // Process Dijkstra
      if (!dijkstraDone) {
        for (let i = 0; i < nodesPerFrame; i++) {
          const result = dijkstraGen.next();
          if (result.done) {
            dijkstraDone = true;
            dijkstraEndTime = performance.now();
            dijkstraResult = result.value;
            if (dijkstraResult) {
              setDijkstraState({
                visitedNodes: dijkstraResult.visitedNodes,
                pathNodes: dijkstraResult.path,
                totalDistance: dijkstraResult.totalDistance,
                elapsedTime: dijkstraEndTime - dijkstraStartTime,
                isRunning: false,
              });
            }
            break;
          } else {
            setDijkstraState(prev => ({
              ...prev,
              visitedNodes: result.value.visited,
            }));
          }
        }
      }

      // Process A*
      if (!astarDone) {
        for (let i = 0; i < nodesPerFrame; i++) {
          const result = astarGen.next();
          if (result.done) {
            astarDone = true;
            astarEndTime = performance.now();
            astarResult = result.value;
            if (astarResult) {
              setAstarState({
                visitedNodes: astarResult.visitedNodes,
                pathNodes: astarResult.path,
                totalDistance: astarResult.totalDistance,
                elapsedTime: astarEndTime - astarStartTime,
                isRunning: false,
              });
            }
            break;
          } else {
            setAstarState(prev => ({
              ...prev,
              visitedNodes: result.value.visited,
            }));
          }
        }
      }

      // Continue or finish
      if (!dijkstraDone || !astarDone) {
        animationRef.current = requestAnimationFrame(animate);
      } else {
        setIsRunning(false);
      }
    };

    animationRef.current = requestAnimationFrame(animate);
  }, [isRunning, startPoint, endPoint, useBidirectional]);

  // Reset with new random locations
  const reset = useCallback(() => {
    if (animationRef.current) {
      cancelAnimationFrame(animationRef.current);
    }
    setIsRunning(false);

    // Generate new random start and end points
    let newStart = getRandomKenyaPoint();
    let newEnd = getRandomKenyaPoint();

    // If graph is loaded, snap to actual road intersections
    if (graphRef.current) {
      const roadStart = getRandomRoadNode(graphRef.current);
      const roadEnd = getRandomRoadNode(graphRef.current);
      if (roadStart) newStart = { lat: roadStart.lat, lng: roadStart.lng };
      if (roadEnd) newEnd = { lat: roadEnd.lat, lng: roadEnd.lng };
    }

    setStartPoint(newStart);
    setEndPoint(newEnd);

    setDijkstraState({
      visitedNodes: [],
      pathNodes: [],
      totalDistance: null,
      elapsedTime: null,
      isRunning: false,
    });
    setAstarState({
      visitedNodes: [],
      pathNodes: [],
      totalDistance: null,
      elapsedTime: null,
      isRunning: false,
    });
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, []);

  return (
    <div className="app-container">
      {/* Header */}
      <header className="app-header">
        <h1 className="app-title">
          Pathfinder Compare
          {isLoadingGraph && (
            <span style={{ fontSize: '0.75rem', color: 'var(--cyan-glow)', marginLeft: 12 }}>
              Loading roads...
            </span>
          )}
          {graphError && (
            <span style={{ fontSize: '0.75rem', color: 'var(--yellow-path)', marginLeft: 12 }}>
              {graphError}
            </span>
          )}
        </h1>
        <div className="control-panel">
          <label className="toggle-switch" title="Toggle bidirectional search (faster but may be less optimal)">
            <input
              type="checkbox"
              checked={useBidirectional}
              onChange={(e) => setUseBidirectional(e.target.checked)}
              disabled={isRunning}
            />
            <span className="toggle-slider"></span>
            <span className="toggle-label">Bidirectional</span>
          </label>
          <button
            className="control-btn primary"
            onClick={runAlgorithms}
            disabled={isRunning || isLoadingGraph}
          >
            {isLoadingGraph ? 'Loading...' : isRunning ? 'Running...' : 'Run Comparison'}
          </button>
          <button
            className="control-btn secondary"
            onClick={reset}
            disabled={isRunning || isLoadingGraph}
          >
            Reset
          </button>
        </div>
      </header>

      {/* Map Panels */}
      <div className="panels-container">
        <MapPanel
          algorithmName={useBidirectional ? "Bidirectional Dijkstra" : "Dijkstra's Algorithm"}
          visitedNodes={dijkstraState.visitedNodes}
          pathNodes={dijkstraState.pathNodes}
          totalDistance={dijkstraState.totalDistance}
          elapsedTime={dijkstraState.elapsedTime}
          isRunning={dijkstraState.isRunning}
          startPoint={startPoint}
          endPoint={endPoint}
          onMapMove={handleMapMove}
          syncedViewState={viewState}
        />
        <MapPanel
          algorithmName="A* Search"
          heuristicName={useBidirectional ? "Bidirectional + Landmarks" : "Landmarks"}
          visitedNodes={astarState.visitedNodes}
          pathNodes={astarState.pathNodes}
          totalDistance={astarState.totalDistance}
          elapsedTime={astarState.elapsedTime}
          isRunning={astarState.isRunning}
          startPoint={startPoint}
          endPoint={endPoint}
          syncedViewState={viewState}
        />
      </div>
    </div>
  );
}
