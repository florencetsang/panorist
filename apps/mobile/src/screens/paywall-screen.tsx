/**
 * Premium paywall: store prices from RevenueCat, purchase and restore. App
 * Store rules: prices come from the store, and there is no link to web
 * checkout. After a purchase the server is asked to sync, and the plan
 * shown everywhere comes from it.
 */

import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, View } from 'react-native';
import type { PurchasesPackage } from 'react-native-purchases';

import { PLAN_COMPARISON } from '@panorist/core/billing';
import { useSession } from '../auth/session.tsx';
import { API_URL } from '../lib/config.ts';
import { setFeatures, useFeatures } from '../lib/features.ts';
import { buy, premiumPackages, purchasesAvailable, restore } from '../lib/purchases.ts';
import { Button, Loading, Notice, Rule, Text } from '../ui/primitives.tsx';
import { font, radius, space, useTheme } from '../ui/theme.ts';

type Offer = { status: 'loading' } | { status: 'ready'; packages: PurchasesPackage[] };

export function PaywallScreen() {
  const { api } = useSession();
  const { features } = useFeatures();
  const { color } = useTheme();
  const [offer, setOffer] = useState<Offer>({ status: 'loading' });
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    // Wait for the user id so RevenueCat is configured and logged in first.
    if (!features) return;
    premiumPackages().then(
      (packages) => !cancelled && setOffer({ status: 'ready', packages }),
      (err) => {
        console.warn('[paywall] offerings failed', err);
        if (!cancelled) setOffer({ status: 'ready', packages: [] });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [features]);

  async function sync(): Promise<boolean> {
    const fresh = await api.syncBilling();
    setFeatures(fresh);
    return fresh.plan === 'premium';
  }

  async function purchase(pkg: PurchasesPackage) {
    setBusy(pkg.identifier);
    try {
      if (!(await buy(pkg))) return;
      const premium = await sync().catch(() => false);
      if (premium) router.back();
      else
        Alert.alert(
          'Thanks!',
          'Your purchase went through. Premium will appear in a minute or two.',
        );
    } catch (err) {
      console.warn('[paywall] purchase failed', err);
      Alert.alert('Purchase didn’t go through', 'You haven’t been charged. Please try again.');
    } finally {
      setBusy(null);
    }
  }

  async function restorePurchases() {
    setBusy('restore');
    try {
      await restore();
      if (await sync()) router.back();
      else
        Alert.alert('Nothing to restore', 'We didn’t find a Premium subscription on this account.');
    } catch (err) {
      console.warn('[paywall] restore failed', err);
      Alert.alert('Couldn’t restore', 'Check your connection and try again.');
    } finally {
      setBusy(null);
    }
  }

  if (!features) return <Loading />;

  return (
    <ScrollView
      style={{ backgroundColor: color.paper }}
      contentContainerStyle={{ padding: space(5), paddingBottom: space(10), gap: space(6) }}
    >
      <View style={{ gap: space(2) }}>
        <Text variant="eyebrow" tone="accent">
          Panorist Premium
        </Text>
        <Text variant="display">Every beat, fully explained</Text>
        <Text tone="muted">
          Follow every topic, ask about anything you read, and keep your whole archive.
        </Text>
      </View>

      <View>
        <Rule strong />
        {PLAN_COMPARISON.map((row) => (
          <View key={row.label}>
            <View style={{ paddingVertical: space(3), gap: space(1) }}>
              <Text>{row.label}</Text>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text variant="small" tone="muted">
                  Free: {row.free}
                </Text>
                <Text variant="small" style={{ fontFamily: font.sansMedium }}>
                  Premium: {row.premium}
                </Text>
              </View>
            </View>
            <Rule />
          </View>
        ))}
      </View>

      {features.plan === 'premium' ? (
        <Notice tone="info">You’re on Premium. Thanks for supporting Panorist.</Notice>
      ) : !purchasesAvailable ? (
        <Notice tone="info">In-app purchases aren’t available in this build.</Notice>
      ) : offer.status === 'loading' ? (
        <Loading />
      ) : offer.packages.length === 0 ? (
        <Notice>We couldn’t load prices from the store. Please try again later.</Notice>
      ) : (
        <View style={{ gap: space(3) }}>
          {offer.packages.map((pkg) => (
            <PackageCard
              key={pkg.identifier}
              pkg={pkg}
              busy={busy === pkg.identifier}
              disabled={busy !== null}
              onPress={() => purchase(pkg)}
            />
          ))}
          <Text variant="small" tone="faint">
            Subscriptions renew automatically unless cancelled at least 24 hours before the period
            ends. Manage or cancel any time in your App Store or Google Play account.
          </Text>
        </View>
      )}

      {purchasesAvailable && features.plan !== 'premium' && (
        <Button
          variant="ghost"
          label="Restore purchases"
          onPress={restorePurchases}
          busy={busy === 'restore'}
          disabled={busy !== null && busy !== 'restore'}
        />
      )}

      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space(5) }}>
        <LinkText label="Terms" url={`${API_URL}/terms`} />
        <LinkText label="Privacy" url={`${API_URL}/privacy`} />
      </View>
    </ScrollView>
  );
}

function PackageCard({
  pkg,
  busy,
  disabled,
  onPress,
}: {
  pkg: PurchasesPackage;
  busy: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { color } = useTheme();
  const yearly = pkg.packageType === 'ANNUAL';
  const intro = pkg.product.introPrice;
  return (
    <View
      style={{
        borderWidth: 1,
        borderColor: yearly ? color.accent : color.rule,
        borderRadius: radius.md,
        padding: space(4),
        gap: space(3),
        backgroundColor: color.surface,
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text variant="heading">{yearly ? 'Yearly' : 'Monthly'}</Text>
        <Text tone="muted">
          {pkg.product.priceString} / {yearly ? 'year' : 'month'}
        </Text>
      </View>
      {intro && intro.price === 0 && (
        <Text variant="small" tone="accent">
          Free for {intro.periodNumberOfUnits} {intro.periodUnit.toLowerCase()}
          {intro.periodNumberOfUnits === 1 ? '' : 's'}, then {pkg.product.priceString}
        </Text>
      )}
      <Button
        label={`Choose ${yearly ? 'yearly' : 'monthly'}`}
        onPress={onPress}
        busy={busy}
        disabled={disabled}
      />
    </View>
  );
}

function LinkText({ label, url }: { label: string; url: string }) {
  return (
    <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(url)}>
      <Text variant="small" tone="muted" style={{ textDecorationLine: 'underline' }}>
        {label}
      </Text>
    </Pressable>
  );
}
