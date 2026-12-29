#pragma once

#include "CoreMinimal.h"
#include "Engine/GameInstance.h"
#include "OrionGameInstance.generated.h"

UCLASS()
class ORIONREMAKE_API UOrionGameInstance : public UGameInstance
{
	GENERATED_BODY()

public:
	virtual void Init() override;

	UPROPERTY(BlueprintReadOnly)
	FString PlayerDisplayName;

	UPROPERTY(BlueprintReadOnly)
	FString ServerURL;

	UPROPERTY(BlueprintReadOnly)
	TMap<FString, bool> OwnedCosmetics;

	UFUNCTION(BlueprintCallable)
	void SetServerURL(const FString& URL);

	UFUNCTION(BlueprintCallable)
	bool OwnsCosmetic(const FString& CosmeticID) const;

	UFUNCTION(BlueprintCallable)
	void UnlockCosmetic(const FString& CosmeticID);
};
