#include "Cosmetics/OrionCosmeticsManager.h"
#include "JsonObjectConverter.h"

void UOrionCosmeticsManager::LoadCosmeticDatabase()
{
	// Load from DataTable or JSON config. Override in Blueprint or fill from server response.
}

TArray<FCosmeticItem> UOrionCosmeticsManager::GetItemsBySlot(ECosmeticSlot Slot) const
{
	TArray<FCosmeticItem> Result;
	for (const FCosmeticItem& Item : AllCosmetics)
	{
		if (Item.Slot == Slot)
			Result.Add(Item);
	}
	return Result;
}

TArray<FCosmeticItem> UOrionCosmeticsManager::GetOwnedItems() const
{
	TArray<FCosmeticItem> Result;
	for (const FCosmeticItem& Item : AllCosmetics)
	{
		if (OwnedItemIDs.Contains(Item.ItemID) || Item.bIsDefault)
			Result.Add(Item);
	}
	return Result;
}

TArray<FCosmeticItem> UOrionCosmeticsManager::GetStoreItems() const
{
	TArray<FCosmeticItem> Result;
	for (const FCosmeticItem& Item : AllCosmetics)
	{
		if (!OwnedItemIDs.Contains(Item.ItemID) && !Item.bIsDefault && Item.Price > 0)
			Result.Add(Item);
	}
	return Result;
}

bool UOrionCosmeticsManager::OwnsItem(const FString& ItemID) const
{
	if (OwnedItemIDs.Contains(ItemID)) return true;
	for (const FCosmeticItem& Item : AllCosmetics)
	{
		if (Item.ItemID == ItemID && Item.bIsDefault) return true;
	}
	return false;
}

bool UOrionCosmeticsManager::CanAfford(const FString& ItemID) const
{
	FCosmeticItem Item = GetItemByID(ItemID);
	return PlayerCurrency >= Item.Price;
}

bool UOrionCosmeticsManager::PurchaseItem(const FString& ItemID)
{
	if (OwnsItem(ItemID)) return false;
	if (!CanAfford(ItemID)) return false;

	FCosmeticItem Item = GetItemByID(ItemID);
	PlayerCurrency -= Item.Price;
	OwnedItemIDs.Add(ItemID);
	return true;
}

void UOrionCosmeticsManager::EquipItem(ECosmeticSlot Slot, const FString& ItemID)
{
	if (OwnsItem(ItemID))
	{
		CurrentLoadout.EquippedItems.Add(Slot, ItemID);
	}
}

FString UOrionCosmeticsManager::GetEquippedItem(ECosmeticSlot Slot) const
{
	const FString* Found = CurrentLoadout.EquippedItems.Find(Slot);
	return Found ? *Found : FString();
}

FCosmeticItem UOrionCosmeticsManager::GetItemByID(const FString& ItemID) const
{
	for (const FCosmeticItem& Item : AllCosmetics)
	{
		if (Item.ItemID == ItemID)
			return Item;
	}
	return FCosmeticItem();
}

FString UOrionCosmeticsManager::SerializeLoadout() const
{
	FString Result;
	for (const auto& Pair : CurrentLoadout.EquippedItems)
	{
		Result += FString::Printf(TEXT("%d:%s;"), (int32)Pair.Key, *Pair.Value);
	}
	return Result;
}

void UOrionCosmeticsManager::DeserializeLoadout(const FString& Data)
{
	CurrentLoadout.EquippedItems.Empty();
	TArray<FString> Pairs;
	Data.ParseIntoArray(Pairs, TEXT(";"), true);
	for (const FString& Pair : Pairs)
	{
		FString SlotStr, ItemID;
		if (Pair.Split(TEXT(":"), &SlotStr, &ItemID))
		{
			int32 SlotInt = FCString::Atoi(*SlotStr);
			CurrentLoadout.EquippedItems.Add((ECosmeticSlot)SlotInt, ItemID);
		}
	}
}

FLinearColor UOrionCosmeticsManager::GetRarityColor(ECosmeticRarity Rarity) const
{
	switch (Rarity)
	{
	case ECosmeticRarity::Common:    return FLinearColor(0.6f, 0.6f, 0.6f);
	case ECosmeticRarity::Uncommon:  return FLinearColor(0.2f, 0.8f, 0.2f);
	case ECosmeticRarity::Rare:      return FLinearColor(0.2f, 0.4f, 1.0f);
	case ECosmeticRarity::Epic:      return FLinearColor(0.6f, 0.2f, 1.0f);
	case ECosmeticRarity::Legendary: return FLinearColor(1.0f, 0.8f, 0.0f);
	default: return FLinearColor::White;
	}
}
