import React from 'react';
import { StyleSheet, View } from 'react-native';
import { VitoOrgControl } from '../../../../components/ui/VitoOrgControl';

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
      <VitoOrgControl<BookingTabKey>
        variant="segmented"
        value={activeTab}
        onChange={onSelectTab}
        options={[
          { key: 'links', label: 'Links', badge: linksCount > 0 ? linksCount : undefined },
          { key: 'appointments', label: 'Recebidos', badge: receivedCount > 0 ? receivedCount : undefined },
        ]}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  segmentContainer: { paddingHorizontal: 20, marginBottom: 12 },
});
