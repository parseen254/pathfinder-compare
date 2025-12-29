'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import dynamic from 'next/dynamic';
import {
  generateKenyaGraph,
  buildGraphFromOSM,
  getRandomKenyaPoint,
  dijkstraGenerator,
  astarGenerator,
  type RoadGraph,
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

  // State for both panels
  const [dijkstraState, setDijkstraState] = useState<{
    visitedNodes: GraphNode[];
    pathNodes: GraphNode[];
    totalDistance: number | null;
    isRunning: boolean;
  }>({
    visitedNodes: [],
    pathNodes: [],
    totalDistance: null,
    isRunning: false,
  });

  const [astarState, setAstarState] = useState<{
    visitedNodes: GraphNode[];
    pathNodes: GraphNode[];
    totalDistance: number | null;
    isRunning: boolean;
  }>({
    visitedNodes: [],
    pathNodes: [],
    totalDistance: null,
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

  // Initialize graph from OpenStreetMap data on mount
  useEffect(() => {
    const loadRoadNetwork = async () => {
      setIsLoadingGraph(true);
      setGraphError(null);

      try {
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
      } catch (error) {
        console.error('Failed to fetch road network:', error);
        setGraphError('Failed to load road data. Using synthetic network.');
        // Fallback to synthetic graph
        graphRef.current = generateKenyaGraph();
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

    // Remove any previous virtual nodes
    graph.nodes.delete('__START__');
    graph.nodes.delete('__END__');

    // Add virtual start/end points connected to multiple nearby road nodes
    // This ensures the path connects properly even if the point is off-road
    graph.addVirtualPoint('__START__', startPoint.lat, startPoint.lng, 5);
    graph.addVirtualPoint('__END__', endPoint.lat, endPoint.lng, 5);

    const startId = '__START__';
    const endId = '__END__';

    setIsRunning(true);

    // Reset states
    setDijkstraState({
      visitedNodes: [],
      pathNodes: [],
      totalDistance: null,
      isRunning: true,
    });
    setAstarState({
      visitedNodes: [],
      pathNodes: [],
      totalDistance: null,
      isRunning: true,
    });

    // Create generators - each with its own copy of the start/end
    const dijkstraGen = dijkstraGenerator(graph, startId, endId);
    const astarGen = astarGenerator(graph, startId, endId);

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
            dijkstraResult = result.value;
            if (dijkstraResult) {
              setDijkstraState({
                visitedNodes: dijkstraResult.visitedNodes,
                pathNodes: dijkstraResult.path,
                totalDistance: dijkstraResult.totalDistance,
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
            astarResult = result.value;
            if (astarResult) {
              setAstarState({
                visitedNodes: astarResult.visitedNodes,
                pathNodes: astarResult.path,
                totalDistance: astarResult.totalDistance,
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
  }, [isRunning, startPoint, endPoint]);

  // Reset with new random locations
  const reset = useCallback(() => {
    if (animationRef.current) {
      cancelAnimationFrame(animationRef.current);
    }
    setIsRunning(false);

    // Generate new random start and end points
    const newStart = getRandomKenyaPoint();
    const newEnd = getRandomKenyaPoint();
    setStartPoint(newStart);
    setEndPoint(newEnd);

    setDijkstraState({
      visitedNodes: [],
      pathNodes: [],
      totalDistance: null,
      isRunning: false,
    });
    setAstarState({
      visitedNodes: [],
      pathNodes: [],
      totalDistance: null,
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
          algorithmName="Dijkstra's Algorithm"
          visitedNodes={dijkstraState.visitedNodes}
          pathNodes={dijkstraState.pathNodes}
          totalDistance={dijkstraState.totalDistance}
          isRunning={dijkstraState.isRunning}
          startPoint={startPoint}
          endPoint={endPoint}
          onMapMove={handleMapMove}
          syncedViewState={viewState}
        />
        <MapPanel
          algorithmName="A* Search"
          heuristicName="Haversine"
          visitedNodes={astarState.visitedNodes}
          pathNodes={astarState.pathNodes}
          totalDistance={astarState.totalDistance}
          isRunning={astarState.isRunning}
          startPoint={startPoint}
          endPoint={endPoint}
          syncedViewState={viewState}
        />
      </div>
    </div>
  );
}
