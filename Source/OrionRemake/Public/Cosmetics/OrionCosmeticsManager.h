#pragma once

#include "CoreMinimal.h"
#include "UObject/NoExportTypes.h"
#include "OrionCosmeticsManager.generated.h"

UENUM(BlueprintType)
enum class ECosmeticSlot : uint8
{
	DiscSkin,
	TrailEffect,
	GoalExplosion,
	PlayerSkin,
	Helmet,
	Gloves,
	BoostTrail,
	Emote,
	Banner,
	Title
};

UENUM(BlueprintType)
enum class ECosmeticRarity : uint8
{
	Common,
	Uncommon,
	Rare,
	Epic,
	Legendary
};

USTRUCT(BlueprintType)
struct FCosmeticItem
{
	GENERATED_BODY()

	UPROPERTY(EditAnywhere, BlueprintReadWrite) FString ItemID;
	UPROPERTY(EditAnywhere, BlueprintReadWrite) FString DisplayName;
	UPROPERTY(EditAnywhere, BlueprintReadWrite) FString Description;
	UPROPERTY(EditAnywhere, BlueprintReadWrite) ECosmeticSlot Slot;
	UPROPERTY(EditAnywhere, BlueprintReadWrite) ECosmeticRarity Rarity;
	UPROPERTY(EditAnywhere, BlueprintReadWrite) int32 Price = 0;
	UPROPERTY(EditAnywhere, BlueprintReadWrite) TSoftObjectPtr<UTexture2D> Thumbnail;
	UPROPERTY(EditAnywhere, BlueprintReadWrite) TSoftObjectPtr<UStaticMesh> Mesh;
	UPROPERTY(EditAnywhere, BlueprintReadWrite) TSoftObjectPtr<UMaterialInterface> Material;
	UPROPERTY(EditAnywhere, BlueprintReadWrite) TSoftObjectPtr<UNiagaraSystem> Effect;
	UPROPERTY(EditAnywhere, BlueprintReadWrite) bool bIsDefault = false;
	UPROPERTY(EditAnywhere, BlueprintReadWrite) FString SeasonID;
};

USTRUCT(BlueprintType)
struct FCosmeticLoadout
{
	GENERATED_BODY()

	UPROPERTY(EditAnywhere, BlueprintReadWrite)
	TMap<ECosmeticSlot, FString> EquippedItems;
};

UCLASS(Blueprintable)
class ORIONREMAKE_API UOrionCosmeticsManager : public UObject
{
	GENERATED_BODY()

public:
	UPROPERTY(BlueprintReadWrite)
	TArray<FCosmeticItem> AllCosmetics;

	UPROPERTY(BlueprintReadWrite)
	TSet<FString> OwnedItemIDs;

	UPROPERTY(BlueprintReadWrite)
	FCosmeticLoadout CurrentLoadout;

	UPROPERTY(BlueprintReadWrite)
	int32 PlayerCurrency = 0;

	UFUNCTION(BlueprintCallable)
	void LoadCosmeticDatabase();

	UFUNCTION(BlueprintCallable)
	TArray<FCosmeticItem> GetItemsBySlot(ECosmeticSlot Slot) const;

	UFUNCTION(BlueprintCallable)
	TArray<FCosmeticItem> GetOwnedItems() const;

	UFUNCTION(BlueprintCallable)
	TArray<FCosmeticItem> GetStoreItems() const;

	UFUNCTION(BlueprintCallable)
	bool OwnsItem(const FString& ItemID) const;

	UFUNCTION(BlueprintCallable)
	bool CanAfford(const FString& ItemID) const;

	UFUNCTION(BlueprintCallable)
	bool PurchaseItem(const FString& ItemID);

	UFUNCTION(BlueprintCallable)
	void EquipItem(ECosmeticSlot Slot, const FString& ItemID);

	UFUNCTION(BlueprintCallable)
	FString GetEquippedItem(ECosmeticSlot Slot) const;

	UFUNCTION(BlueprintCallable)
	FCosmeticItem GetItemByID(const FString& ItemID) const;

	UFUNCTION(BlueprintCallable)
	FString SerializeLoadout() const;

	UFUNCTION(BlueprintCallable)
	void DeserializeLoadout(const FString& Data);

	UFUNCTION(BlueprintCallable)
	FLinearColor GetRarityColor(ECosmeticRarity Rarity) const;
};
