import React from 'react';
import {View, StyleSheet} from 'react-native';

export default function SkyIllustration({night}: {night: boolean}) {
  if (night) {
    return (
      <View style={[styles.sky, {backgroundColor: '#0b1024'}]}>
        <View style={styles.moonCrescent}>
          <View style={styles.moonBody} />
          <View style={styles.moonBite} />
        </View>
        <View style={[styles.star, {top: 14, left: 30}]} />
        <View style={[styles.star, {top: 34, left: 90, width: 3, height: 3}]} />
        <View style={[styles.star, {top: 10, left: 150}]} />
        <View style={[styles.star, {top: 46, left: 200, width: 3, height: 3}]} />
        <View style={[styles.star, {top: 20, left: 250}]} />
        <View style={styles.mountainsRow}>
          <View style={[styles.mountain, {backgroundColor: '#171c3a', left: -20}]} />
          <View style={[styles.mountain, {backgroundColor: '#1f254a', left: 60, height: 70}]} />
          <View style={[styles.mountain, {backgroundColor: '#171c3a', left: 160}]} />
        </View>
      </View>
    );
  }
  return (
    <View style={[styles.sky, {backgroundColor: '#ffe9b8'}]}>
      <View style={styles.sunGlow} />
      <View style={styles.sunBody} />
      <View style={styles.mountainsRow}>
        <View style={[styles.mountain, {backgroundColor: '#6fae5f', left: -20}]} />
        <View style={[styles.mountain, {backgroundColor: '#4f8f47', left: 60, height: 70}]} />
        <View style={[styles.mountain, {backgroundColor: '#6fae5f', left: 160}]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sky: {flex: 1, position: 'relative', overflow: 'hidden'},
  moonCrescent: {position: 'absolute', top: 24, right: 40, width: 56, height: 56},
  moonBody: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#f4f0ff',
  },
  moonBite: {
    position: 'absolute',
    top: -6,
    left: 14,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#0b1024',
  },
  star: {
    position: 'absolute',
    width: 2,
    height: 2,
    borderRadius: 2,
    backgroundColor: '#ffffff',
  },
  sunGlow: {
    position: 'absolute',
    top: 10,
    right: 30,
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: '#ffd27a',
    opacity: 0.5,
  },
  sunBody: {
    position: 'absolute',
    top: 32,
    right: 52,
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: '#ffb830',
  },
  mountainsRow: {
    position: 'absolute',
    bottom: -10,
    left: 0,
    right: 0,
    height: 120,
  },
  mountain: {
    position: 'absolute',
    bottom: -60,
    width: 140,
    height: 140,
    borderRadius: 24,
    transform: [{rotate: '45deg'}],
  },
});
