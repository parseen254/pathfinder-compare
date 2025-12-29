'use client';

import { useRef, useEffect, useState, useCallback } from 'react';
import Map, { Source, Layer, Marker, NavigationControl, type MapRef } from 'react-map-gl/maplibre';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { GraphNode, PathResult } from '@/lib/pathfinding';

// Dark map style - Carto Dark Matter (free, no API key)
const MAP_STYLE = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';

interface MapPanelProps {
    algorithmName: string;
    heuristicName?: string;
    visitedNodes: GraphNode[];
    pathNodes: GraphNode[];
    totalDistance: number | null;
    elapsedTime: number | null; // Time in milliseconds
    isRunning: boolean;
    startPoint: { lat: number; lng: number } | null;
    endPoint: { lat: number; lng: number } | null;
    onMapMove?: (viewState: { longitude: number; latitude: number; zoom: number }) => void;
    syncedViewState?: { longitude: number; latitude: number; zoom: number };
}

export default function MapPanel({
    algorithmName,
    heuristicName,
    visitedNodes,
    pathNodes,
    totalDistance,
    elapsedTime,
    isRunning,
    startPoint,
    endPoint,
    onMapMove,
    syncedViewState,
}: MapPanelProps) {
    const mapRef = useRef<MapRef>(null);
    const [mapLoaded, setMapLoaded] = useState(false);
    const [viewState, setViewState] = useState({
        longitude: 36.85,
        latitude: -1.25,
        zoom: 11,
    });

    // Sync view state from parent if provided
    useEffect(() => {
        if (syncedViewState) {
            setViewState(syncedViewState);
        }
    }, [syncedViewState]);

    const handleMove = useCallback(
        (evt: { viewState: { longitude: number; latitude: number; zoom: number } }) => {
            setViewState(evt.viewState);
            onMapMove?.(evt.viewState);
        },
        [onMapMove]
    );

    const handleLoad = useCallback(() => {
        setMapLoaded(true);
    }, []);

    // Convert visited nodes to GeoJSON for visualization
    const visitedGeoJSON = {
        type: 'FeatureCollection' as const,
        features: visitedNodes.map(node => ({
            type: 'Feature' as const,
            geometry: {
                type: 'Point' as const,
                coordinates: [node.lng, node.lat],
            },
            properties: { id: node.id },
        })),
    };

    // Convert path to GeoJSON line
    const pathGeoJSON = {
        type: 'Feature' as const,
        geometry: {
            type: 'LineString' as const,
            coordinates: pathNodes.map(node => [node.lng, node.lat]),
        },
        properties: {},
    };

    // Visited nodes layer style
    const visitedLayerStyle = {
        id: 'visited-nodes',
        type: 'circle' as const,
        paint: {
            'circle-radius': 3,
            'circle-color': '#00dffc',
            'circle-opacity': 0.6,
            'circle-blur': 0.5,
        },
    };

    // Path layer style
    const pathLayerStyle = {
        id: 'path-line',
        type: 'line' as const,
        paint: {
            'line-color': '#ffd93d',
            'line-width': 4,
            'line-opacity': 1,
        },
        layout: {
            'line-cap': 'round' as const,
            'line-join': 'round' as const,
        },
    };

    // Path glow layer
    const pathGlowStyle = {
        id: 'path-glow',
        type: 'line' as const,
        paint: {
            'line-color': '#ffd93d',
            'line-width': 12,
            'line-opacity': 0.3,
            'line-blur': 4,
        },
        layout: {
            'line-cap': 'round' as const,
            'line-join': 'round' as const,
        },
    };

    return (
        <div className="map-panel">
            {/* Stats Header */}
            <div className="stats-header">
                <div className="algorithm-title">
                    {algorithmName}
                    {heuristicName && (
                        <span style={{ color: 'var(--text-secondary)', fontWeight: 400 }}>
                            {' '}(Heuristic: {heuristicName})
                        </span>
                    )}
                </div>
                <div className="stats-group">
                    <div className="stat-item">
                        <span className="stat-label">Visited Nodes</span>
                        <span className="stat-value">
                            {visitedNodes.length.toLocaleString()}
                        </span>
                    </div>
                    <div className="stat-item">
                        <span className="stat-label">Time</span>
                        <span className={`stat-value ${elapsedTime !== null ? 'time' : 'pending'}`}>
                            {elapsedTime !== null
                                ? elapsedTime < 1000
                                    ? `${elapsedTime.toFixed(0)} ms`
                                    : `${(elapsedTime / 1000).toFixed(2)} s`
                                : '--'}
                        </span>
                    </div>
                    <div className="stat-item">
                        <span className="stat-label">Distance</span>
                        <span className={`stat-value ${totalDistance !== null ? 'distance' : 'pending'}`}>
                            {totalDistance !== null
                                ? `${totalDistance.toFixed(2)} km`
                                : '--'}
                        </span>
                    </div>
                </div>
            </div>

            {/* Map Container */}
            <div className="map-container">
                <Map
                    ref={mapRef}
                    {...viewState}
                    onMove={handleMove}
                    onLoad={handleLoad}
                    style={{ width: '100%', height: '100%' }}
                    mapStyle={MAP_STYLE}
                >
                    <NavigationControl position="top-left" showCompass={false} />

                    {/* Visited nodes layer - only render after map is loaded */}
                    {mapLoaded && visitedNodes.length > 0 && (
                        <Source id="visited-source" type="geojson" data={visitedGeoJSON}>
                            <Layer {...visitedLayerStyle} />
                        </Source>
                    )}

                    {/* Path layers */}
                    {mapLoaded && pathNodes.length > 1 && (
                        <Source id="path-source" type="geojson" data={pathGeoJSON}>
                            <Layer {...pathGlowStyle} />
                            <Layer {...pathLayerStyle} />
                        </Source>
                    )}

                    {/* Start Marker */}
                    {startPoint && (
                        <Marker longitude={startPoint.lng} latitude={startPoint.lat} anchor="bottom">
                            <div
                                style={{
                                    width: 24,
                                    height: 24,
                                    background: 'var(--green-marker)',
                                    borderRadius: '50% 50% 50% 0',
                                    transform: 'rotate(-45deg)',
                                    boxShadow: '0 0 15px var(--green-marker)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                }}
                            >
                                <div
                                    style={{
                                        width: 8,
                                        height: 8,
                                        background: '#fff',
                                        borderRadius: '50%',
                                        transform: 'rotate(45deg)',
                                    }}
                                />
                            </div>
                        </Marker>
                    )}

                    {/* End Marker */}
                    {endPoint && (
                        <Marker longitude={endPoint.lng} latitude={endPoint.lat} anchor="bottom">
                            <div
                                style={{
                                    width: 24,
                                    height: 24,
                                    background: 'var(--red-marker)',
                                    borderRadius: '50% 50% 50% 0',
                                    transform: 'rotate(-45deg)',
                                    boxShadow: '0 0 15px var(--red-marker)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                }}
                            >
                                <div
                                    style={{
                                        width: 8,
                                        height: 8,
                                        background: '#fff',
                                        borderRadius: '50%',
                                        transform: 'rotate(45deg)',
                                    }}
                                />
                            </div>
                        </Marker>
                    )}
                </Map>

                {/* Loading overlay */}
                {isRunning && (
                    <div className="loading-overlay">
                        <div className="loading-spinner" />
                    </div>
                )}
            </div>
        </div>
    );
}
