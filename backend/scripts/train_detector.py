from ultralytics import YOLO
import yaml
import os

if __name__ == '__main__':
    # 1. Generate the dataset configuration
    data = {
        'path': os.path.abspath('datasets/cyanoscan'),
        'train': 'images/train',
        'val': 'images/val',
        'names': {0: 'cyano_gas_vesicle', 1: 'non_responsive'}
    }
    os.makedirs('datasets/cyanoscan', exist_ok=True)
    with open('datasets/cyanoscan/dataset.yaml', 'w') as f:
        yaml.dump(data, f)

    # 2. Load the lightweight Nano model for fast edge inference
    model = YOLO('yolov8n.pt') 

    # 3. Train on GPU 0 with locked augmentations
    results = model.train(
        data='datasets/cyanoscan/dataset.yaml',
        epochs=100,
        imgsz=640,
        device='cuda:0', 
        optimizer='AdamW',
        lr0=0.001,
        cos_lr=True,
        hsv_h=0.015, hsv_s=0.7, hsv_v=0.4, 
        mosaic=1.0,
        flipud=0.0, # CRITICAL: Do not flip vertically
        project='runs/detect',
        name='cyanoscan_yolo'
    )
    print("YOLOv8 training complete. Best weights saved to runs/detect/cyanoscan_yolo/weights/best.pt")