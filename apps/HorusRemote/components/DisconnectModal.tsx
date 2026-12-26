import React from 'react';
import { HudModal } from './hud/Hud';
import { HUD, FONT, hudStyles } from './hud/theme';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { LogOut, X } from 'lucide-react-native';

interface DisconnectModalProps {
  visible: boolean;
  deviceName?: string;
  onClose: () => void;
  onConfirm: () => void;
}

export const DisconnectModal: React.FC<DisconnectModalProps> = ({ visible, deviceName, onClose, onConfirm }) => {
  return (
    <HudModal visible={visible} onRequestClose={onClose} align="fill">
      <View style={styles.overlay}>
        <View style={styles.modalContent}>
          
          <View style={styles.header}>
            <Text style={styles.title}>Déconnexion</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <X color={HUD.text} size={24} />
            </TouchableOpacity>
          </View>

          <View style={styles.body}>
            <LogOut color={HUD.magenta} size={48} style={styles.icon} />
            <Text style={styles.text}>
              Voulez-vous vous déconnecter de {deviceName ? `l'appareil "${deviceName}"` : 'cet appareil'} ?
            </Text>
            <Text style={styles.subtext}>La lecture sera arrêtée.</Text>
          </View>

          <View style={styles.footer}>
            <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
              <Text style={styles.cancelBtnText}>Annuler</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.confirmBtn} onPress={onConfirm}>
              <Text style={styles.confirmBtnText}>Déconnecter</Text>
            </TouchableOpacity>
          </View>

        </View>
      </View>
    </HudModal>
  );
};

const styles = hudStyles(() => ({
  overlay: {
    flex: 1,
    backgroundColor: 'transparent',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalContent: {
    backgroundColor: HUD.panel,
    padding: 24,
    width: '100%',
    maxWidth: 400,
    borderWidth: 1,
    borderColor: 'rgba(255, 42, 109, 0.2)', // Bordure légèrement rouge pour l'alerte
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  title: {
    color: HUD.text,
    fontFamily: FONT.mono,
    fontSize: 20,
  },
  closeBtn: {
    padding: 4,
  },
  body: {
    alignItems: 'center',
    marginBottom: 30,
  },
  icon: {
    marginBottom: 16,
  },
  text: {
    color: HUD.text,
    fontFamily: FONT.mono,
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 8,
  },
  subtext: {
    color: HUD.textDim,
    fontFamily: FONT.mono,
    fontSize: 14,
    textAlign: 'center',
  },
  footer: {
    flexDirection: 'row',
    gap: 12,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    alignItems: 'center',
  },
  cancelBtnText: {
    color: HUD.text,
    fontFamily: FONT.mono,
    fontSize: 16,
  },
  confirmBtn: {
    flex: 1,
    paddingVertical: 14,
    backgroundColor: 'rgba(255, 42, 109, 0.2)',
    borderWidth: 1,
    borderColor: HUD.magenta,
    alignItems: 'center',
  },
  confirmBtnText: {
    color: HUD.magenta,
    fontFamily: FONT.mono,
    fontSize: 16,
  }
}));
