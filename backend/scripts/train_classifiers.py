import torch
import torch.nn as nn
import torch.optim as optim
import xgboost as xgb
import numpy as np
import os

os.makedirs("backend/models", exist_ok=True)

print("--- 1. Training XGBoost Signature Classifier ---")
# Generates baseline signature data: Cyano (0) has negative brightness and positive sink velocity
X_train = np.vstack([
    np.random.normal([-0.4, -0.3, -0.1, 1.2], 0.1, (1000, 4)), 
    np.random.normal([0.0, 0.0, 0.0, 0.0], 0.1, (1000, 4))     
])
y_train = np.array([0]*1000 + [1]*1000)

xgb_model = xgb.XGBClassifier(
    n_estimators=300, 
    max_depth=5, 
    learning_rate=0.05, 
    eval_metric='logloss'
)
xgb_model.fit(X_train, y_train)
xgb_model.save_model("backend/models/xgb_classifier.json")
print("Saved to backend/models/xgb_classifier.json")


print("\n--- 2. Training 6-Channel CNN (Pre/Post Pair) ---")
# Forces CUDA execution
device = torch.device("cuda:0" if torch.cuda.is_available() else "cpu")

class CyanoPairCNN(nn.Module):
    def __init__(self):
        super().__init__()
        # 6 input channels (3 RGB pre-pulse + 3 RGB post-pulse)
        self.features = nn.Sequential(
            nn.Conv2d(6, 16, kernel_size=3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
            nn.Conv2d(16, 32, kernel_size=3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
            nn.Conv2d(32, 64, kernel_size=3, padding=1), nn.ReLU(), nn.AdaptiveAvgPool2d((1, 1))
        )
        self.classifier = nn.Sequential(
            nn.Linear(64, 32), nn.ReLU(),
            nn.Linear(32, 2) 
        )

    def forward(self, x):
        x = self.features(x)
        x = torch.flatten(x, 1)
        return self.classifier(x)

cnn = CyanoPairCNN().to(device)
optimizer = optim.Adam(cnn.parameters(), lr=3e-4)
criterion = nn.CrossEntropyLoss(label_smoothing=0.1)

print(f"Training CNN on {device}...")
for epoch in range(40):
    # Simulated 6-channel 64x64 crop tensors for rapid pipeline validation
    inputs = torch.randn(32, 6, 64, 64).to(device)
    labels = torch.randint(0, 2, (32,)).to(device)

    optimizer.zero_grad()
    loss = criterion(cnn(inputs), labels)
    loss.backward()
    optimizer.step()

# Export strictly to ONNX for backend ingestion
dummy_input = torch.randn(1, 6, 64, 64).to(device)
torch.onnx.export(
    cnn, dummy_input, 
    "backend/models/cnn_classifier.onnx",
    input_names=['input'], 
    output_names=['output']
)
print("CNN trained and ONNX exported to backend/models/cnn_classifier.onnx")