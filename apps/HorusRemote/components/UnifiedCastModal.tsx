import React, { useEffect, useState } from 'react';
import { HudModal } from './hud/Hud';
import { HUD, FONT, hudStyles, tint } from './hud/theme';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { useDevices, CastContext } from 'react-native-google-cast';
import { useDlnaDiscovery, DlnaDevice } from '../hooks/useDlnaDiscovery';
import { Download, Monitor, Radio, Tv, X, RefreshCw, Terminal } from 'lucide-react-native';

export type RemoteDeliveryMode = 'direct' | 'cache';
export type RemoteCacheQuality = 720 | 1080;

interface UnifiedCastModalProps {
  visible: boolean;
  onClose: () => void;
  onSelectCast: (mode: RemoteDeliveryMode, quality: RemoteCacheQuality) => void;
  onSelectDlna: (
    device: DlnaDevice,
    mode: RemoteDeliveryMode,
    quality: RemoteCacheQuality
  ) => void;
}

export const UnifiedCastModal: React.FC<UnifiedCastModalProps> = ({
  visible,
  onClose,
  onSelectCast,
  onSelectDlna,
}) => {
  // Découverte Chromecast
  const castDevices = useDevices();

  // Découverte DLNA
  const { devices: dlnaDevices, isSearching, startDiscovery, logs } = useDlnaDiscovery();
  const [showDebug, setShowDebug] = useState(false);
  const [deliveryMode, setDeliveryMode] = useState<RemoteDeliveryMode>('direct');
  const [cacheQuality, setCacheQuality] = useState<RemoteCacheQuality>(720);

  useEffect(() => {
    if (visible) {
      startDiscovery();
    }
  }, [visible, startDiscovery]);

  const handleCastSelect = (deviceId: string) => {
    onSelectCast(deliveryMode, cacheQuality);
    CastContext.getSessionManager().startSession(deviceId).catch(console.error);
    onClose();
  };

  const handleDlnaSelect = (device: DlnaDevice) => {
    onSelectDlna(device, deliveryMode, cacheQuality);
    onClose();
  };

  return (
    <HudModal visible={visible} onRequestClose={onClose} align="fill">
      <View style={styles.overlay}>
        <View style={styles.modalContent}>

          <View style={styles.header}>
            <Text style={styles.title}>Cast & DLNA</Text>
            <View style={styles.headerActions}>
              <TouchableOpacity
                onPress={() => setShowDebug(!showDebug)}
                style={[styles.refreshBtn, showDebug && { backgroundColor: tint(0.2) }]}
              >
                <Terminal color={HUD.cyan} size={20} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={startDiscovery}
                style={[styles.refreshBtn, isSearching && styles.refreshBtnDisabled]}
                disabled={isSearching}
              >
                <RefreshCw color={isSearching ? HUD.label : HUD.cyan} size={20} />
              </TouchableOpacity>
              <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                <X color={HUD.text} size={24} />
              </TouchableOpacity>
            </View>
          </View>

          {isSearching && (
            <View style={styles.searchingContainer}>
              <ActivityIndicator color={HUD.cyan} />
              <Text style={styles.searchingText}>Recherche d'appareils sur le réseau local...</Text>
            </View>
          )}

          {!showDebug && (
            <View style={styles.modeSection}>
              <Text style={styles.sectionTitle}>Mode de diffusion</Text>
              <View style={styles.modeRow}>
                <TouchableOpacity
                  style={[
                    styles.modeButton,
                    deliveryMode === 'direct' && styles.modeButtonActive,
                  ]}
                  onPress={() => setDeliveryMode('direct')}
                >
                  <Radio
                    color={deliveryMode === 'direct' ? HUD.cyan : HUD.label}
                    size={22}
                  />
                  <Text style={styles.modeButtonTitle}>Immédiat</Text>
                  <Text style={styles.modeButtonText}>Démarre sans attendre</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.modeButton,
                    deliveryMode === 'cache' && styles.modeButtonActive,
                  ]}
                  onPress={() => setDeliveryMode('cache')}
                >
                  <Download
                    color={deliveryMode === 'cache' ? HUD.cyan : HUD.label}
                    size={22}
                  />
                  <Text style={styles.modeButtonTitle}>Téléchargement complet</Text>
                  <Text style={styles.modeButtonText}>Lecture TV stabilisée</Text>
                </TouchableOpacity>
              </View>
              {deliveryMode === 'cache' && (
                <View style={styles.qualitySection}>
                  <Text style={styles.sectionTitle}>Qualité du téléchargement</Text>
                  <View style={styles.modeRow}>
                    <TouchableOpacity
                      style={[
                        styles.qualityButton,
                        cacheQuality === 720 && styles.modeButtonActive,
                      ]}
                      onPress={() => setCacheQuality(720)}
                    >
                      <Text style={styles.modeButtonTitle}>720p rapide</Text>
                      <Text style={styles.modeButtonText}>Moins lourd et plus rapide</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        styles.qualityButton,
                        cacheQuality === 1080 && styles.modeButtonActive,
                      ]}
                      onPress={() => setCacheQuality(1080)}
                    >
                      <Text style={styles.modeButtonTitle}>1080p maximale</Text>
                      <Text style={styles.modeButtonText}>Plus net, téléchargement plus long</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>
          )}

          {showDebug ? (
            <View style={styles.debugContainer}>
              <View style={styles.debugHeader}>
                <Text style={styles.debugTitle}>Logs de Découverte (Debug)</Text>
                <TouchableOpacity onPress={() => setShowDebug(false)}>
                  <Text style={styles.debugCloseText}>Fermer</Text>
                </TouchableOpacity>
              </View>
              <ScrollView style={styles.debugScroll} nestedScrollEnabled={true}>
                {logs.length === 0 ? (
                  <Text style={styles.debugLogLine}>Aucun log disponible pour le moment.</Text>
                ) : (
                  logs.map((log, index) => (
                    <Text
                      key={index}
                      style={[
                        styles.debugLogLine,
                        log.includes('Error') || log.includes('Failed') ? styles.debugLogLineError : null,
                        log.includes('successful') || log.includes('Discovered') ? styles.debugLogLineSuccess : null
                      ]}
                    >
                      {log}
                    </Text>
                  ))
                )}
              </ScrollView>
            </View>
          ) : (
            <ScrollView style={styles.listContainer}>
              {/* Google Cast Devices */}
              {castDevices.length > 0 && (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>Google Cast</Text>
                  {castDevices.map((device) => (
                    <TouchableOpacity
                      key={device.deviceId}
                      style={styles.deviceItem}
                      onPress={() => handleCastSelect(device.deviceId)}
                    >
                      <View style={styles.iconContainer}>
                        <Monitor color={HUD.cyan} size={24} />
                      </View>
                      <View style={styles.deviceInfo}>
                        <Text style={styles.deviceName}>{device.friendlyName}</Text>
                        <Text style={styles.deviceType}>Chromecast</Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              )}

              {/* DLNA / UPnP Devices */}
              {dlnaDevices.length > 0 && (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>Appareils DLNA / Box TV</Text>
                  {dlnaDevices.map((device) => (
                    <TouchableOpacity
                      key={device.id}
                      style={styles.deviceItem}
                      onPress={() => handleDlnaSelect(device)}
                    >
                      <View style={styles.iconContainer}>
                        <Tv color={HUD.cyan} size={24} />
                      </View>
                      <View style={styles.deviceInfo}>
                        <Text style={styles.deviceName}>{device.name}</Text>
                        <Text style={styles.deviceType}>DLNA • {device.ip}</Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              )}

              {!isSearching && castDevices.length === 0 && dlnaDevices.length === 0 && (
                <View style={styles.emptyContainer}>
                  <Text style={styles.emptyText}>Aucun appareil détecté.</Text>
                  <Text style={styles.emptySubtext}>Assurez-vous d'être sur le même réseau WiFi que votre TV ou Box.</Text>
                  <TouchableOpacity onPress={startDiscovery} style={styles.retryBtn}>
                    <RefreshCw color={HUD.cyan} size={18} />
                    <Text style={styles.retryText}>Réessayer</Text>
                  </TouchableOpacity>
                </View>
              )}
            </ScrollView>
          )}

        </View>
      </View>
    </HudModal>
  );
};

const styles = hudStyles(() => ({
  overlay: {
    flex: 1,
    backgroundColor: 'transparent',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: HUD.panel,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    maxHeight: '80%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  title: {
    color: HUD.text,
    fontFamily: FONT.mono,
    fontSize: 20,
  },
  refreshBtn: {
    padding: 8,
    backgroundColor: tint(0.08),
  },
  refreshBtnDisabled: {
    opacity: 0.4,
  },
  closeBtn: {
    padding: 4,
  },
  searchingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: tint(0.1),
    padding: 12,
    marginBottom: 20,
  },
  searchingText: {
    color: HUD.cyan,
    marginLeft: 10,
    fontFamily: FONT.mono,
    fontSize: 14,
  },
  modeSection: {
    marginBottom: 20,
  },
  modeRow: {
    flexDirection: 'row',
    gap: 10,
  },
  modeButton: {
    flex: 1,
    minHeight: 112,
    padding: 14,
    borderWidth: 1,
    borderColor: HUD.line,
    backgroundColor: HUD.bg,
  },
  qualitySection: {
    marginTop: 18,
  },
  qualityButton: {
    flex: 1,
    minHeight: 78,
    padding: 12,
    borderWidth: 1,
    borderColor: HUD.line,
    backgroundColor: HUD.bg,
  },
  modeButtonActive: {
    borderColor: HUD.cyan,
    backgroundColor: tint(0.08),
  },
  modeButtonTitle: {
    color: HUD.text,
    fontFamily: FONT.mono,
    fontSize: 13,
    marginTop: 8,
  },
  modeButtonText: {
    color: HUD.label,
    fontFamily: FONT.mono,
    fontSize: 11,
    marginTop: 4,
  },
  listContainer: {
    marginBottom: 10,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    color: HUD.textDim,
    fontFamily: FONT.mono,
    fontSize: 14,
    marginBottom: 12,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  deviceItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: HUD.bg,
    padding: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
  },
  iconContainer: {
    width: 48,
    height: 48,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  deviceInfo: {
    flex: 1,
  },
  deviceName: {
    color: HUD.text,
    fontFamily: FONT.mono,
    fontSize: 16,
    marginBottom: 4,
  },
  deviceType: {
    color: HUD.label,
    fontFamily: FONT.mono,
    fontSize: 13,
  },
  emptyContainer: {
    padding: 40,
    alignItems: 'center',
  },
  emptyText: {
    color: HUD.text,
    fontFamily: FONT.mono,
    fontSize: 16,
    marginBottom: 8,
  },
  emptySubtext: {
    color: HUD.label,
    textAlign: 'center',
    fontFamily: FONT.mono,
    fontSize: 14,
    marginBottom: 20,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: tint(0.1),
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: tint(0.2),
  },
  retryText: {
    color: HUD.cyan,
    fontFamily: FONT.mono,
    fontSize: 15,
  },
  debugContainer: {
    backgroundColor: HUD.bg,
    padding: 16,
    maxHeight: 350,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  debugHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
    paddingBottom: 8,
    marginBottom: 8,
  },
  debugTitle: {
    color: HUD.textDim,
    fontSize: 14,
    fontFamily: FONT.mono,
  },
  debugCloseText: {
    color: HUD.text,
    fontFamily: FONT.mono,
    fontSize: 12,
  },
  debugScroll: {
    maxHeight: 300,
  },
  debugLogLine: {
    color: HUD.text,
    fontSize: 11,
    fontFamily: FONT.mono,
    marginBottom: 4,
  },
  debugLogLineError: {
    color: HUD.magenta,
  },
  debugLogLineSuccess: {
    color: HUD.green,
  },
}));
