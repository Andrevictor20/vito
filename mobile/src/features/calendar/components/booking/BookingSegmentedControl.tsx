import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LiquidSegmentedControl } from '../../../../components/glass';

export type BookingTabKey = 'links' | 'appointments';

interface BookingSegmentedControlProps {
  activeTab: BookingTabKey;
  linksCount: number;
  receivedCount: number;
  onSelectTab: (tab: BookingTabKey) => void;
}

export const BookingSegmentedControl: React.FC<BookingSegmentedControlProps> = ({
  activeTab,
  linksCount,
  receivedCount,
  onSelectTab,
}) => {
  return (
    <View style={styles.segmentContainer}>
      <LiquidSegmentedControl
        value={activeTab}
        onChange={(id) => onSelectTab(id as BookingTabKey)}
        options={[
          { id: 'links', label: 'Links', badge: linksCount > 0 ? linksCount : undefined },
          { id: 'appointments', label: 'Recebidos', badge: receivedCount > 0 ? receivedCount : undefined },
        ]}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  segmentContainer: { paddingHorizontal: 20, marginBottom: 12 },
});
